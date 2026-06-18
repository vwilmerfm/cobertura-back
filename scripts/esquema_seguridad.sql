create table roles
(
    id          serial
        primary key,
    nombre      varchar(50) not null
        unique,
    descripcion text
);

alter table roles
    owner to postgres;

create table usuarios
(
    id            serial
        primary key,
    username      varchar(100) not null
        unique,
    password_hash varchar(255),
    email         varchar(150),
    origen_auth   varchar(20)  not null
        constraint usuarios_origen_auth_check
            check ((origen_auth)::text = ANY ((ARRAY ['AD'::character varying, 'LOCAL'::character varying])::text[])),
    rol_id        integer
        references roles,
    activo        boolean   default true,
    created_at    timestamp default CURRENT_TIMESTAMP
);

alter table usuarios
    owner to postgres;

create table historial_sesiones
(
    id            serial
        primary key,
    username      varchar(100) not null,
    exitoso       boolean      not null,
    origen_auth   varchar(20),
    ip_address    varchar(45),
    fecha_intento timestamp default CURRENT_TIMESTAMP
);

alter table historial_sesiones
    owner to postgres;
