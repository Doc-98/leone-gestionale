/**
 * Modulo notifiche: invio delle email (SMTP configurato con spring.mail.*) e registro di tutte le email, inviate o no;
 * avvisi per lo staff (la campanella, ADR 0039) con {@link it.leonexiii.gestionale.notifiche.Avvisi} e i conteggi
 * «da fare» che gli altri moduli forniscono con {@link it.leonexiii.gestionale.notifiche.FonteDaFare}.
 * Senza server di posta configurato le email si registrano come «non inviate»: si vedono, ma non partono.
 * Gli altri moduli usano {@link it.leonexiii.gestionale.notifiche.Posta} e {@link it.leonexiii.gestionale.notifiche.Avvisi}.
 */
package it.leonexiii.gestionale.notifiche;
