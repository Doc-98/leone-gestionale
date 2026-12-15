-- PIN demo «1234» sui principali account demo per provare il cambio operatore rapido (ADR 0040).
-- giulia@demo.leone resta senza PIN per verificare entrambi i casi.

update account
set pin_hash = '{bcrypt}$2a$10$ZTj5IsywqUuQnSobpHrQ2usbR3eHZDuk03cheZgqP2T0FiRePBwp2',
    pin_impostato_il = now()
where email in (
    'admin@demo.leone',
    'coordinatore@demo.leone',
    'segreteria@demo.leone',
    'staff@demo.leone'
);
