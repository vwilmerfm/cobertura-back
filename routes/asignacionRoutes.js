const express = require('express');
const router = express.Router();
const asignacionController = require('../controllers/asignacionController');
const { verificarToken } = require('../middleware/authMiddleware');

router.get('/departamentos', verificarToken, asignacionController.getDepartamentos);
router.get('/provincias/:cod_depto', verificarToken, asignacionController.getProvincias);
router.get('/municipios/:cod_prov', verificarToken, asignacionController.getMunicipios);
router.get('/areas-censales/:cod_mpio', verificarToken, asignacionController.getAreasCensales);
router.post('/brigadas', verificarToken, asignacionController.crearBrigada);
router.get('/brigadas', verificarToken, asignacionController.getBrigadas);
router.get('/personal-disponible', verificarToken, asignacionController.getPersonalPorBrigada);
router.get('/roles-brigada', verificarToken, asignacionController.getRolesBrigada);
router.post('/asignar-personal', verificarToken, asignacionController.asignarPersonalBrigada);
router.get('/personal-asignado/:id_brigada', verificarToken, asignacionController.getPersonalAsignado);
router.get('/personal-edicion', verificarToken, asignacionController.getPersonalParaEdicion);
router.put('/editar-personal', verificarToken, asignacionController.editarPersonalBrigada);
router.get('/historial-brigada/:id_brigada', verificarToken, asignacionController.getHistorialBrigada);
router.get('/municipios-por-depto/:cod_depto', verificarToken, asignacionController.getMunicipiosPorDepto);

module.exports = router;