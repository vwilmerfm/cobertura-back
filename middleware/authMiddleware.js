const jwt = require('jsonwebtoken');

const verificarToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token)
        return res.status(401).json({ error: 'Acceso denegado. No se proporcionó un token.' });

    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch (error) {
        return res.status(403).json({ error: 'Token inválido o expirado.' });
    }
};


const esRol = (rolesPermitidos, mensaje) => {
    return (req, res, next) => {
        if (!req.user || !rolesPermitidos.includes(req.user.id_rol))
            return res.status(403).json({
                error: mensaje
            });
        next();
    };
};

module.exports = { verificarToken, esRol };