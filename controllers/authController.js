const pool = require('../config/db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const ROLES_CON_ACCESO = (process.env.ROLES_DE_ACCESO_AL_SISTEMA || '-1').split(',').map(Number);

exports.login = async (req, res) => {
    const { username, password } = req.body;

    try {
        const query = `
            SELECT u.*, r.descripcion as rol_nombre 
            FROM seg_usuario u 
            LEFT JOIN seg_rol r ON u.id_rol = r.id_rol 
            WHERE u.login = $1 
        `;

        const result = await pool.query(query, [username]);
        const user = result.rows[0];

        if (!user) {
            return res.status(401).json({ error: 'Usuario no encontrado o credenciales no válidas' });
        }

        if (!ROLES_CON_ACCESO.includes(user.id_rol)) {
            return res.status(403).json({ error: 'Acceso denegado: Tu rol no tiene permisos para ingresar a este sistema.' });
        }

        if (user.estado !== 'ELABORADO' && user.estado !== 'ACTIVO') {
            return res.status(403).json({ error: 'Acceso denegado: El usuario se encuentra inactivo.' });
        }

        const passwordMatch = await bcrypt.compare(password, user.password);

        if (!passwordMatch) {
            return res.status(401).json({ error: 'Credenciales no válidas' });
        }

        const token = jwt.sign(
            {
                id: user.id_usuario,
                username: user.login,
                role: user.rol_nombre,
                id_rol: user.id_rol
            },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        res.json({
            mensaje: 'Autenticación exitosa',
            token,
            user: { username: user.login, role: user.rol_nombre, id_rol: user.id_rol }
        });

    } catch (error) {
        console.error('Error en login:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};