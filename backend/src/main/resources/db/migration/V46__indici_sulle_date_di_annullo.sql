-- L'elenco «Annullamenti» (ADR 0031) cerca per periodo sulla data di annullo: indici parziali, solo sulle righe annullate
-- (poche rispetto alle registrazioni).
create index pagamento_annullato on pagamento (annullato_il) where annullato_il is not null;
create index addebito_annullato on addebito (annullato_il) where annullato_il is not null;
create index ricevuta_annullata on ricevuta (annullata_il) where annullata_il is not null;
create index abbonamento_annullato on abbonamento (annullato_il) where annullato_il is not null;
create index tesseramento_annullato on tesseramento (annullato_il) where annullato_il is not null;
create index certificato_medico_annullato on certificato_medico (annullato_il) where annullato_il is not null;
create index sospensione_annullata on sospensione (annullata_il) where annullata_il is not null;
