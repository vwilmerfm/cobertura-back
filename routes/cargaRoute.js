const express = require('express');
const router = express.Router();

const cargaController = require('../controllers/cargaController');
const { verificarToken } = require('../middleware/authMiddleware');


/*router.post('/carga/asignar', verificarToken, cargaController.asignarCarga);
router.get('/carga', verificarToken, cargaController.obtenerCargas);
router.get('/carga/:id', verificarToken, cargaController.obtenerCargaPorId);
router.get('/carga/usuario/:usuario_id', verificarToken, cargaController.obtenerCargasPorUsuario);
router.put('/carga/:id', verificarToken, cargaController.actualizarCarga);
router.delete('/carga/:id', verificarToken, cargaController.eliminarCarga);*/
//asignacion de carga

router.get('/getMunicipiosFilterDepto/:cod_depto', verificarToken, cargaController.getMunicipiosFilterDepto);
router.get('/getAreasCensalesFiltroMpio/:con_mpio', verificarToken, cargaController.getAreasCensalesFiltroMpio);
router.get('/getSectorCensalGeom/:con_area_ca', verificarToken, cargaController.getSectorCensalGeom);
router.post('/getBrigadasFiltro', verificarToken, cargaController.getBrigadasFiltro);
router.post('/insertarAsignacion', verificarToken, cargaController.insertarAsignacion);
router.post('/getSectorAsignadoFiltro', verificarToken, cargaController.getSectorAsignadoFiltro);
router.delete('/eliminarAsignacion/:id_brigada/:id_upm', verificarToken, cargaController.eliminarAsignacion);
router.post('/actualizarAsignacion', verificarToken, cargaController.actualizarAsignacion);



module.exports = router;
