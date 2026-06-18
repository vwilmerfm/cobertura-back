const pool = require('../config/db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const ActiveDirectory = require('activedirectory2');

const ROLES_CON_ACCESO = (process.env.ROLES_DE_ACCESO_AL_SISTEMA || '-1').split(',').map(Number);

const adConfig = {
    url: process.env.AD_URL,
    baseDN: process.env.AD_BASE_DN,
    username: process.env.AD_USER,
    password: process.env.AD_PASSWORD
};

const ad = new ActiveDirectory(adConfig);

exports.login = async (req, res) => {
    const { username, password } = req.body;

    try {
        let isAuthenticated = false;
        let origenAuth = '';

        const ad = new ActiveDirectory(adConfig);
        const userPrincipalName = `${username}@ine.gov.bo`;

        const authAD = () => new Promise((resolve) => {
            ad.authenticate(userPrincipalName, password, (err, auth) => {
                if (err || !auth) resolve(false);
                else resolve(true);
            });
        });

        const adExitoso = await authAD();

        if (adExitoso) {
            isAuthenticated = true;
            origenAuth = 'AD';
        }

        const query = `
            SELECT u.*, r.descripcion as rol_nombre
            FROM seg_usuario u
                     LEFT JOIN seg_rol r ON u.id_rol = r.id_rol
            WHERE u.login = $1
        `;

        const result = await pool.query(query, [username]);
        let user = result.rows[0];

        if (adExitoso && !user) {
            const rolPorDefecto = ROLES_CON_ACCESO[0];

            console.log('rolPorDefecto [0]', rolPorDefecto);

            const insertQuery = `
                INSERT INTO seg_usuario (
                    login,
                    password,
                    id_persona,
                    fecha_vigente,
                    estado,
                    usucre,
                    feccre,
                    id_rol,
                    id_brigada
                ) VALUES (
                             $1,
                             NULL,
                             -1,
                             NOW() + INTERVAL '1 YEAR',
                             'ACTIVO',
                             $1,
                             NOW(),
                             $2,
                             -1
                         ) RETURNING *;
            `;

            await pool.query(insertQuery, [username, rolPorDefecto]);

            const newResult = await pool.query(query, [username]);
            user = newResult.rows[0];
        }
        else if (!adExitoso) {
            if (user && user.password) {
                const passwordMatch = await bcrypt.compare(password, user.password);
                if (passwordMatch) {
                    isAuthenticated = true;
                    origenAuth = 'LOCAL';
                }
            }
        }

        if (!isAuthenticated || !user) {
            return res.status(401).json({ error: 'Usuario no encontrado o credenciales no válidas' });
        }

        if (!ROLES_CON_ACCESO.includes(user.id_rol)) {
            return res.status(403).json({ error: 'Acceso denegado: Tu rol no tiene permisos para ingresar a este sistema.' });
        }

        if (user.estado !== 'ELABORADO' && user.estado !== 'ACTIVO') {
            return res.status(403).json({ error: 'Acceso denegado: El usuario se encuentra inactivo.' });
        }

        const token = jwt.sign(
            {
                id: user.id_usuario,
                username: user.login,
                role: user.rol_nombre,
                id_rol: user.id_rol,
                origen: origenAuth
            },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        res.json({
            mensaje: `Autenticación exitosa vía ${origenAuth}`,
            token,
            user: {
                username: user.login,
                role: user.rol_nombre,
                id_rol: user.id_rol,
                origen: origenAuth
            }
        });

    } catch (error) {
        console.error('Error en login:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.getUsuarios = async (req, res) => {
    try {
        const query = `
            SELECT 
                u.id_usuario as id, 
                u.login as username, 
                '' as email, 
                CASE WHEN u.password IS NULL THEN 'AD' ELSE 'LOCAL' END as origen_auth, 
                CASE WHEN u.estado IN ('ACTIVO', 'ELABORADO') THEN true ELSE false END as activo, 
                u.id_rol as rol_id, 
                r.descripcion as rol_nombre, 
                u.feccre as created_at
            FROM seg_usuario u
            LEFT JOIN seg_rol r ON u.id_rol = r.id_rol
            WHERE r.id_dominio IN (1, 2, 3)
            ORDER BY u.id_usuario DESC
        `;
        const result = await pool.query(query);
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error al obtener usuarios' });
    }
};

exports.getRoles = async (req, res) => {
    try {
        const query = `
            SELECT r.id_rol as id, r.descripcion as nombre, r.sigla as descripcion 
            FROM seg_rol r
            WHERE r.id_dominio IN (1, 2, 3)
            ORDER BY id_rol ASC
        `;
        const result = await pool.query(query);
        res.json(result.rows);
    } catch (error) {
        res.status(500).json({ error: 'Error al obtener roles' });
    }
};

exports.updateUsuario = async (req, res) => {
    const { id } = req.params;
    const { rol_id, activo } = req.body;

    const nuevoEstado = activo ? 'ACTIVO' : 'INACTIVO';
    const usuMod = req.user ? req.user.username : 'SISTEMA';

    try {
        const query = `
            UPDATE seg_usuario 
            SET id_rol = $1, estado = $2, usumod = $3, fecmod = NOW()
            WHERE id_usuario = $4 
            RETURNING id_usuario as id, login as username, estado, id_rol
        `;
        const result = await pool.query(query, [rol_id, nuevoEstado, usuMod, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }
        res.json({ mensaje: 'Usuario actualizado correctamente', usuario: result.rows[0] });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error al actualizar el usuario' });
    }
};

exports.crearUsuarioAdmin = async (req, res) => {
    const { username, password } = req.body;
    const id_rol = req.body.rol_id || 37;
    const usuCre = req.user ? req.user.username : 'ADMIN_LOCAL';

    if (!password) {
        return res.status(400).json({ error: 'Los usuarios locales requieren una contraseña obligatoria.' });
    }

    try {
        const password_hash = await bcrypt.hash(password, 10);

        const query = `
            INSERT INTO seg_usuario (
                login, password, id_persona, fecha_vigente, estado, usucre, feccre, id_rol, id_brigada
            ) VALUES (
                $1, $2, -1, NOW() + INTERVAL '1 YEAR', 'ACTIVO', $3, NOW(), $4, -1
            ) RETURNING id_usuario as id, login as username, estado, id_rol
        `;

        const result = await pool.query(query, [username, password_hash, usuCre, id_rol]);

        res.status(201).json({
            mensaje: 'Usuario administrador local registrado exitosamente',
            usuario: result.rows[0]
        });

    } catch (error) {
        if (error.code === '23505') {
            return res.status(400).json({ error: 'El nombre de usuario ya está registrado.' });
        }
        console.error('Error al crear usuario local:', error);
        res.status(500).json({ error: 'Error interno al registrar el usuario local.' });
    }
};

exports.crearUsuario = async (req, res) => {
    const { username } = req.body;
    const id_rol = req.body.rol_id;
    const usuCre = req.user ? req.user.username : 'ADMIN_AD';

    try {
        const query = `
            INSERT INTO seg_usuario (
                login, password, id_persona, fecha_vigente, estado, usucre, feccre, id_rol, id_brigada
            ) VALUES (
                $1, NULL, -1, NOW() + INTERVAL '1 YEAR', 'ACTIVO', $2, NOW(), $3, -1
            ) RETURNING id_usuario as id, login as username, estado, id_rol
        `;

        const result = await pool.query(query, [username, usuCre, id_rol]);
        res.json({ mensaje: 'Usuario de AD agregado exitosamente', usuario: result.rows[0] });

    } catch (error) {
        if (error.code === '23505') {
            return res.status(400).json({ error: 'Este usuario del AD ya está registrado en el sistema.' });
        }
        console.error(error);
        res.status(500).json({ error: 'Error al agregar usuario de AD' });
    }
};

exports.buscarUsuariosAD = (req, res) => {
    const { search } = req.params;

    if (!search || search.length < 3) {
        return res.status(400).json({ error: 'Debes ingresar al menos 3 caracteres para buscar.' });
    }

    const ldapQuery = `(&(objectCategory=person)(objectClass=user)(|(sAMAccountName=*${search}*)(mail=*${search}*)(displayName=*${search}*)))`;

    ad.findUsers(ldapQuery, (err, users) => {
        if (err) {
            console.error('Error buscando en AD:', err);
            return res.status(500).json({ error: 'Error al consultar el Active Directory' });
        }

        if (!users || users.length === 0) return res.json([]);

        const mappedUsers = users.map(u => ({
            username: u.sAMAccountName,
            email: u.mail || '',
            nombre_completo: u.displayName || '',
            origen_auth: 'AD'
        }));

        res.json(mappedUsers);
    });
};