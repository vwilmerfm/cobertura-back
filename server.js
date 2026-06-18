const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();

app.use(cors());
app.use(express.json());

const authRoutes = require('./routes/authRoute');
const asignacionRoutes = require('./routes/asignacionRoutes');

const cargaRoutes = require('./routes/cargaRoute');
const coberturaRoutes = require('./routes/coberturaRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/asignacion', asignacionRoutes);
app.use('/api/cobertura', coberturaRoutes );

app.use('/api/importacion', require('./routes/importacionRoutes'));
app.use('/api/reportes', require('./routes/reportesRoutes'));

app.use('/api/asignacion-carga', cargaRoutes);

app.use('/api/public', require('./routes/publicRoutes'));

const PORT = process.env.PORT || 2026;

app.listen(PORT, () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);
});