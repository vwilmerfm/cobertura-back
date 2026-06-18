module.exports = {
  apps: [
    {
      name: 'monitoreo-cobertura',
      script: 'server.js',
      instances: 'max',
      exec_mode: 'cluster',
      watch: false,
      max_memory_restart: '500M',
     /* env: {
        NODE_ENV: 'production',
        ROLES_DE_ACCESO_AL_SISTEMA: '32,33',
        ROLES_OPERATIVOS: '34',
        ROLES_BRIGADA: '34,35,36'
      }*/
    },
    
  ],
};
