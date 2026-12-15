//! Lettore NFC da scrivania tramite PC/SC (`winscard.dll` su Windows, ADR 0037).
//!
//! Legge l'UID dei braccialetti/tessere contactless appoggiati su un lettore USB PC/SC
//! (es. ACR122U, ACR1252U, Omnikey) inviando l'APDU standard `Get UID` (`FF CA 00 00 00`).
//! Emette gli eventi `nfc-lettura` e `nfc-stato` verso la finestra `principale`.

use pcsc::{Context, Error as PcscError, Protocols, ReaderState, Scope, ShareMode, State};
use serde::Serialize;
use std::ffi::CString;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

/// Comando APDU PC/SC standard (sezione 3.2.2.1.3) per leggere l'UID del tag contactless.
pub const APDU_GET_UID: [u8; 5] = [0xFF, 0xCA, 0x00, 0x00, 0x00];

/// Intervallo minimo prima di riaccettare lo stesso codice (allineato al lettore su telefono).
pub const PAUSA_DEBOUNCE_MS: u64 = 2500;

/// Intervallo di polling per riconoscere collegamenti/scollegamenti USB e fermare il thread in fretta.
const ATTESA_POLLING: Duration = Duration::from_millis(500);

/// Nome della finestra principale verso cui emettere gli eventi.
const FINESTRA_PRINCIPALE: &str = "principale";

/// Ordine con cui comporre i byte esadecimali dell'UID letto via PC/SC.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrdineByte {
    /// Ordine restituito dal lettore (`[0x04, 0xA1, 0xB2, 0xC3]` → `04A1B2C3`).
    Standard,
    /// Ordine invertito per byte (`[0x04, 0xA1, 0xB2, 0xC3]` → `C3B2A104`).
    Invertito,
}

impl OrdineByte {
    pub fn da_testo(valore: Option<&str>) -> Self {
        match valore.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
            Some("invertito") => Self::Invertito,
            _ => Self::Standard,
        }
    }

    pub fn come_testo(self) -> &'static str {
        match self {
            Self::Standard => "standard",
            Self::Invertito => "invertito",
        }
    }
}

/// Stato serializzato esposto al frontend dal comando `stato_lettore_nfc` e dall'evento `nfc-stato`.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StatoLettoreNfc {
    pub attivo: bool,
    pub lettore: Option<String>,
    pub lettori: Vec<String>,
    pub ordine_byte: String,
    pub ultimo_codice: Option<String>,
    pub errore: Option<String>,
}

/// Payload dell'evento `nfc-lettura` inviato alla finestra `principale`.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EventoLetturaNfc {
    pub codice: String,
    pub lettore: String,
    pub istante: String,
}

/// Estrae l'UID in esadecimale maiuscolo dalla risposta APDU (`<uid...> 90 00`).
pub fn estrai_uid(risposta: &[u8], ordine: OrdineByte) -> Result<String, String> {
    if risposta.len() < 4 {
        return Err("Risposta del lettore NFC troppo corta.".into());
    }
    let len = risposta.len();
    let sw1 = risposta[len - 2];
    let sw2 = risposta[len - 1];
    if sw1 != 0x90 || sw2 != 0x00 {
        return Err(format!("Lettura UID non riuscita (codice {sw1:02X}{sw2:02X})."));
    }
    let uid = &risposta[..len - 2];
    if uid.len() < 2 {
        return Err("UID del braccialetto non valido.".into());
    }
    let mut out = String::with_capacity(uid.len() * 2);
    match ordine {
        OrdineByte::Standard => {
            for b in uid {
                out.push_str(&format!("{b:02X}"));
            }
        }
        OrdineByte::Invertito => {
            for b in uid.iter().rev() {
                out.push_str(&format!("{b:02X}"));
            }
        }
    }
    Ok(out)
}

/// Scarta letture ripetute dello stesso codice dentro `pausa`, accettando subito codici diversi.
pub struct FiltroDebounce {
    pausa: Duration,
    ultimo: Option<(String, Instant)>,
}

impl FiltroDebounce {
    pub fn nuovo(pausa: Duration) -> Self {
        Self { pausa, ultimo: None }
    }

    pub fn accetta(&mut self, codice: &str, adesso: Instant) -> bool {
        if let Some((ref prec, istante)) = self.ultimo {
            if prec == codice && adesso.saturating_duration_since(istante) < self.pausa {
                return false;
            }
        }
        self.ultimo = Some((codice.to_string(), adesso));
        true
    }
}

struct StatoInterno {
    generazione: u64,
    attivo: bool,
    lettore_scelto: Option<String>,
    lettore_attivo: Option<String>,
    lettori: Vec<String>,
    ordine_byte: OrdineByte,
    ultimo_codice: Option<String>,
    errore: Option<String>,
    arresto: Option<Arc<AtomicBool>>,
}

impl StatoInterno {
    fn istantanea(&self) -> StatoLettoreNfc {
        StatoLettoreNfc {
            attivo: self.attivo,
            lettore: self.lettore_attivo.clone().or_else(|| self.lettore_scelto.clone()),
            lettori: self.lettori.clone(),
            ordine_byte: self.ordine_byte.come_testo().to_string(),
            ultimo_codice: self.ultimo_codice.clone(),
            errore: self.errore.clone(),
        }
    }
}

/// Gestore condiviso nello stato Tauri: controlla il thread di ascolto PC/SC.
pub struct GestoreNfc {
    interno: Arc<Mutex<StatoInterno>>,
}

impl GestoreNfc {
    pub fn nuovo() -> Self {
        Self {
            interno: Arc::new(Mutex::new(StatoInterno {
                generazione: 0,
                attivo: false,
                lettore_scelto: None,
                lettore_attivo: None,
                lettori: Vec::new(),
                ordine_byte: OrdineByte::Standard,
                ultimo_codice: None,
                errore: None,
                arresto: None,
            })),
        }
    }

    /// Elenca i lettori PC/SC collegati adesso e aggiorna la cache nello stato.
    pub fn elenca_lettori(&self) -> Result<Vec<String>, String> {
        let lista = leggi_lettori_sistema()?;
        if let Ok(mut s) = self.interno.lock() {
            s.lettori = lista.clone();
            if s.errore.is_some() && !lista.is_empty() {
                s.errore = None;
            }
        }
        Ok(lista)
    }

    /// Restituisce lo stato corrente aggiornando l'elenco dei lettori se il thread non è attivo.
    pub fn stato(&self) -> StatoLettoreNfc {
        let attivo = self.interno.lock().map(|s| s.attivo).unwrap_or(false);
        if !attivo {
            if let Ok(lista) = leggi_lettori_sistema() {
                if let Ok(mut s) = self.interno.lock() {
                    s.lettori = lista;
                }
            }
        }
        self.interno
            .lock()
            .map(|s| s.istantanea())
            .unwrap_or(StatoLettoreNfc {
                attivo: false,
                lettore: None,
                lettori: Vec::new(),
                ordine_byte: OrdineByte::Standard.come_testo().to_string(),
                ultimo_codice: None,
                errore: Some("Stato lettore NFC non disponibile.".into()),
            })
    }

    /// Avvia o riavvia l'ascolto in background su PC/SC.
    pub fn avvia(
        &self,
        app: AppHandle,
        lettore: Option<String>,
        ordine_byte: Option<String>,
    ) -> Result<StatoLettoreNfc, String> {
        let ordine = OrdineByte::da_testo(ordine_byte.as_deref());
        let lettore_pulito = lettore.and_then(|l| {
            let t = l.trim().to_string();
            if t.is_empty() { None } else { Some(t) }
        });
        let lettori_iniziali = leggi_lettori_sistema().unwrap_or_default();

        let (generazione, arresto, istantanea) = {
            let mut s = self.interno.lock().map_err(|_| "Stato lettore NFC bloccato.".to_string())?;
            if let Some(vecchio) = s.arresto.take() {
                vecchio.store(true, Ordering::SeqCst);
            }
            s.generazione = s.generazione.wrapping_add(1);
            let flag = Arc::new(AtomicBool::new(false));
            s.attivo = true;
            s.lettore_scelto = lettore_pulito.clone();
            s.lettore_attivo = scegli_lettore(&lettori_iniziali, lettore_pulito.as_deref());
            s.lettori = lettori_iniziali;
            s.ordine_byte = ordine;
            s.errore = None;
            s.arresto = Some(Arc::clone(&flag));
            (s.generazione, flag, s.istantanea())
        };

        let _ = app.emit_to(FINESTRA_PRINCIPALE, "nfc-stato", &istantanea);

        let interno = Arc::clone(&self.interno);
        thread::Builder::new()
            .name("leone-nfc-pcsc".into())
            .spawn(move || {
                ciclo_ascolto(app, interno, generazione, arresto, lettore_pulito, ordine);
            })
            .map_err(|e| format!("Impossibile avviare l'ascolto NFC: {e}"))?;

        Ok(istantanea)
    }

    /// Ferma il thread in ascolto e notifica il nuovo stato al frontend.
    pub fn ferma(&self, app: &AppHandle) -> StatoLettoreNfc {
        let istantanea = {
            let Ok(mut s) = self.interno.lock() else {
                return StatoLettoreNfc {
                    attivo: false,
                    lettore: None,
                    lettori: Vec::new(),
                    ordine_byte: OrdineByte::Standard.come_testo().to_string(),
                    ultimo_codice: None,
                    errore: None,
                };
            };
            if let Some(flag) = s.arresto.take() {
                flag.store(true, Ordering::SeqCst);
            }
            s.generazione = s.generazione.wrapping_add(1);
            s.attivo = false;
            s.lettore_attivo = None;
            s.errore = None;
            s.istantanea()
        };
        let _ = app.emit_to(FINESTRA_PRINCIPALE, "nfc-stato", &istantanea);
        istantanea
    }
}

fn leggi_lettori_sistema() -> Result<Vec<String>, String> {
    let ctx = match Context::establish(Scope::User) {
        Ok(c) => c,
        Err(PcscError::NoService | PcscError::ServiceStopped) => return Ok(Vec::new()),
        Err(e) => return Err(format!("Servizio Smart Card non disponibile: {e}")),
    };
    elenca_da_contesto(&ctx)
}

fn elenca_da_contesto(ctx: &Context) -> Result<Vec<String>, String> {
    let len = match ctx.list_readers_len() {
        Ok(n) => n,
        Err(PcscError::NoReadersAvailable | PcscError::NoService | PcscError::ServiceStopped) => {
            return Ok(Vec::new());
        }
        Err(e) => return Err(format!("Errore nella ricerca dei lettori NFC: {e}")),
    };
    if len == 0 {
        return Ok(Vec::new());
    }
    let mut buf = vec![0u8; len];
    let nomi = match ctx.list_readers(&mut buf) {
        Ok(iter) => iter,
        Err(PcscError::NoReadersAvailable | PcscError::NoService | PcscError::ServiceStopped) => {
            return Ok(Vec::new());
        }
        Err(e) => return Err(format!("Errore nella lettura dei nomi dei lettori NFC: {e}")),
    };
    Ok(nomi
        .filter_map(|cstr| cstr.to_str().ok().map(|s| s.to_string()))
        .filter(|s| !s.is_empty())
        .collect())
}

fn scegli_lettore(disponibili: &[String], preferito: Option<&str>) -> Option<String> {
    if let Some(p) = preferito {
        if disponibili.iter().any(|d| d == p) {
            return Some(p.to_string());
        }
    }
    disponibili.first().cloned()
}

fn aggiorna_e_notifica<F>(
    app: &AppHandle,
    interno: &Arc<Mutex<StatoInterno>>,
    generazione: u64,
    modifica: F,
) where
    F: FnOnce(&mut StatoInterno) -> bool,
{
    let da_emettere = {
        let Ok(mut s) = interno.lock() else { return };
        if s.generazione != generazione {
            return;
        }
        if modifica(&mut s) {
            Some(s.istantanea())
        } else {
            None
        }
    };
    if let Some(stato) = da_emettere {
        let _ = app.emit_to(FINESTRA_PRINCIPALE, "nfc-stato", &stato);
    }
}

fn ciclo_ascolto(
    app: AppHandle,
    interno: Arc<Mutex<StatoInterno>>,
    generazione: u64,
    arresto: Arc<AtomicBool>,
    preferito: Option<String>,
    ordine: OrdineByte,
) {
    let mut debounce = FiltroDebounce::nuovo(Duration::from_millis(PAUSA_DEBOUNCE_MS));

    while !arresto.load(Ordering::Relaxed) {
        let ctx = match Context::establish(Scope::User) {
            Ok(c) => c,
            Err(PcscError::NoService | PcscError::ServiceStopped) => {
                aggiorna_e_notifica(&app, &interno, generazione, |s| {
                    let cambiato = !s.lettori.is_empty() || s.lettore_attivo.is_some() || s.errore.is_some();
                    s.lettori.clear();
                    s.lettore_attivo = None;
                    s.errore = None;
                    cambiato
                });
                thread::sleep(ATTESA_POLLING);
                continue;
            }
            Err(e) => {
                let msg = format!("Servizio Smart Card non disponibile: {e}");
                aggiorna_e_notifica(&app, &interno, generazione, |s| {
                    let cambiato = s.errore.as_deref() != Some(msg.as_str()) || s.lettore_attivo.is_some();
                    s.lettore_attivo = None;
                    s.errore = Some(msg);
                    cambiato
                });
                thread::sleep(Duration::from_secs(1));
                continue;
            }
        };

        let mut stato_corrente: Option<(String, ReaderState)> = None;

        while !arresto.load(Ordering::Relaxed) {
            let lettori = match elenca_da_contesto(&ctx) {
                Ok(l) => l,
                Err(msg) => {
                    aggiorna_e_notifica(&app, &interno, generazione, |s| {
                        let cambiato = s.errore.as_deref() != Some(msg.as_str());
                        s.errore = Some(msg);
                        s.lettore_attivo = None;
                        cambiato
                    });
                    // Riprova a riaprire il contesto PC/SC nel ciclo esterno
                    break;
                }
            };

            let scelto = scegli_lettore(&lettori, preferito.as_deref());
            aggiorna_e_notifica(&app, &interno, generazione, |s| {
                let cambiato = s.lettori != lettori || s.lettore_attivo != scelto || s.errore.is_some();
                s.lettori = lettori.clone();
                s.lettore_attivo = scelto.clone();
                s.errore = None;
                cambiato
            });

            let Some(nome_lettore) = scelto else {
                stato_corrente = None;
                thread::sleep(ATTESA_POLLING);
                continue;
            };

            let serve_nuovo_stato = stato_corrente
                .as_ref()
                .map(|(n, _)| n != &nome_lettore)
                .unwrap_or(true);
            if serve_nuovo_stato {
                let Ok(cname) = CString::new(nome_lettore.as_str()) else {
                    thread::sleep(ATTESA_POLLING);
                    continue;
                };
                stato_corrente = Some((nome_lettore.clone(), ReaderState::new(cname, State::UNAWARE)));
            }

            let Some((ref nome, ref mut rs)) = stato_corrente else {
                continue;
            };

            let era_presente = rs.current_state().contains(State::PRESENT);
            let esito = ctx.get_status_change(ATTESA_POLLING, std::slice::from_mut(rs));
            match esito {
                Ok(()) => {
                    let evento = rs.event_state();
                    rs.sync_current_state();
                    let adesso_presente = evento.contains(State::PRESENT);
                    let scollegato = evento.contains(State::UNKNOWN) || evento.contains(State::UNAVAILABLE);
                    if scollegato {
                        stato_corrente = None;
                        continue;
                    }
                    if adesso_presente && !era_presente {
                        leggi_e_invia(
                            &app,
                            &interno,
                            generazione,
                            &ctx,
                            nome,
                            ordine,
                            &mut debounce,
                        );
                    }
                }
                Err(PcscError::Timeout) => continue,
                Err(PcscError::NoService | PcscError::ServiceStopped | PcscError::Cancelled) => {
                    break;
                }
                Err(_) => {
                    stato_corrente = None;
                    thread::sleep(ATTESA_POLLING);
                }
            }
        }
    }
}

fn leggi_e_invia(
    app: &AppHandle,
    interno: &Arc<Mutex<StatoInterno>>,
    generazione: u64,
    ctx: &Context,
    nome_lettore: &str,
    ordine: OrdineByte,
    debounce: &mut FiltroDebounce,
) {
    let Ok(cname) = CString::new(nome_lettore) else { return };
    let card = match ctx.connect(&cname, ShareMode::Shared, Protocols::ANY) {
        Ok(c) => c,
        Err(_) => return,
    };
    let mut rapdu_buf = [0u8; 64];
    let risposta = match card.transmit(&APDU_GET_UID, &mut rapdu_buf) {
        Ok(r) => r,
        Err(_) => return,
    };
    let Ok(codice) = estrai_uid(risposta, ordine) else { return };
    if !debounce.accetta(&codice, Instant::now()) {
        return;
    }

    let still_current = {
        let Ok(mut s) = interno.lock() else { return };
        if s.generazione != generazione {
            false
        } else {
            s.ultimo_codice = Some(codice.clone());
            s.errore = None;
            true
        }
    };
    if !still_current {
        return;
    }

    let evento = EventoLetturaNfc {
        codice,
        lettore: nome_lettore.to_string(),
        istante: istante_iso_utc(),
    };
    let _ = app.emit_to(FINESTRA_PRINCIPALE, "nfc-lettura", &evento);
}

/// Formatta l'istante UTC corrente in ISO 8601 (`YYYY-MM-DDTHH:MM:SSZ`) senza dipendenze esterne.
fn istante_iso_utc() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let giorni = (secs / 86_400) as i64;
    let resto = secs % 86_400;
    let ora = resto / 3_600;
    let min = (resto % 3_600) / 60;
    let sec = resto % 60;

    // Algoritmo di Howard Hinnant per data civile da giorni dal 1970-01-01
    let z = giorni + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let mut y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    if m <= 2 {
        y += 1;
    }
    format!("{y:04}-{m:02}-{d:02}T{ora:02}:{min:02}:{sec:02}Z")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn estrae_uid_4_byte_standard_e_invertito() {
        let risposta = [0x04, 0xA1, 0xB2, 0xC3, 0x90, 0x00];
        assert_eq!(estrai_uid(&risposta, OrdineByte::Standard), Ok("04A1B2C3".into()));
        assert_eq!(estrai_uid(&risposta, OrdineByte::Invertito), Ok("C3B2A104".into()));
    }

    #[test]
    fn estrae_uid_7_byte_standard_e_invertito() {
        let risposta = [0x04, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x90, 0x00];
        assert_eq!(estrai_uid(&risposta, OrdineByte::Standard), Ok("04112233445566".into()));
        assert_eq!(estrai_uid(&risposta, OrdineByte::Invertito), Ok("66554433221104".into()));
    }

    #[test]
    fn rifiuta_status_word_di_errore() {
        let risposta = [0x04, 0xA1, 0xB2, 0xC3, 0x63, 0x00];
        assert!(estrai_uid(&risposta, OrdineByte::Standard).is_err());
    }

    #[test]
    fn rifiuta_risposta_troppo_corta() {
        assert!(estrai_uid(&[0x90, 0x00], OrdineByte::Standard).is_err());
        assert!(estrai_uid(&[0x04, 0x90, 0x00], OrdineByte::Standard).is_err());
    }

    #[test]
    fn ordine_byte_da_testo_gestisce_default_e_varianti() {
        assert_eq!(OrdineByte::da_testo(None), OrdineByte::Standard);
        assert_eq!(OrdineByte::da_testo(Some("standard")), OrdineByte::Standard);
        assert_eq!(OrdineByte::da_testo(Some("INVERTITO")), OrdineByte::Invertito);
        assert_eq!(OrdineByte::da_testo(Some("altro")), OrdineByte::Standard);
    }

    #[test]
    fn debounce_blocca_stesso_codice_e_accetta_codice_diverso() {
        let mut filtro = FiltroDebounce::nuovo(Duration::from_millis(PAUSA_DEBOUNCE_MS));
        let t0 = Instant::now();
        assert!(filtro.accetta("04A1B2C3", t0));
        assert!(!filtro.accetta("04A1B2C3", t0 + Duration::from_millis(1000)));
        assert!(filtro.accetta("11223344", t0 + Duration::from_millis(1200)));
        assert!(filtro.accetta("04A1B2C3", t0 + Duration::from_millis(1500)));
        assert!(!filtro.accetta("04A1B2C3", t0 + Duration::from_millis(3900)));
        assert!(filtro.accetta("04A1B2C3", t0 + Duration::from_millis(4000)));
    }
}
