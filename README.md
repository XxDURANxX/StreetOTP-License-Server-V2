# StreetOTP License Server

Sistema completo de gestión de licencias para la extensión StreetOTP de Chrome.

## Características

- ✅ Panel administrativo web moderno y seguro
- ✅ Generación de licencias con múltiples tipos (1 mes, 1 año, sin límite)
- ✅ Sistema de autenticación seguro con JWT
- ✅ Base de datos PostgreSQL para producción (Render.com)
- ✅ Base de datos SQLite para desarrollo local
- ✅ Registro de auditoría completo
- ✅ Sistema de solicitudes de licencia
- ✅ Notificaciones de vencimiento (programado)
- ✅ API RESTful para validación de licencias
- ✅ Seguridad con rate limiting y helmet
- ✅ Despliegue automático en Render.com

## Instalación Local

### Requisitos Previos

- Node.js 16+ instalado
- npm o yarn

### Pasos de Instalación

1. **Navegar al directorio del servidor**
   ```bash
   cd c:\Users\A¨x\Desktop\StreetOTP-License-Server
   ```

2. **Instalar dependencias**
   ```bash
   npm install
   ```

3. **Configurar variables de entorno**
   
   Copia `.env.example` a `.env` y cambia las credenciales:
   ```bash
   cp .env.example .env
   ```
   
   Edita `.env` y cambia:
   ```
   ADMIN_USERNAME=tu_usuario
   ADMIN_PASSWORD=tu_contraseña_segura
   ADMIN_EMAIL=tu@email.com
   JWT_SECRET=tu_secreto_jwt_muy_largo_y_seguro
   LICENSE_SECRET_KEY=tu_secreto_de_licencia_muy_largo_y_seguro
   ```

   **IMPORTANTE:** Cambia todas las contraseñas y secretos por valores seguros y únicos.

4. **Iniciar el servidor**
   ```bash
   npm start
   ```

   El servidor iniciará en `http://localhost:3000`

## Despliegue en Render.com

### Opción 1: Despliegue Automático con render.yaml

1. **Subir el código a GitHub**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git push origin main
   ```

2. **Crear cuenta en Render.com**
   - Ve a [render.com](https://render.com)
   - Crea una cuenta gratuita
   - Conecta tu repositorio de GitHub

3. **Desplegar automáticamente**
   - Render detectará el archivo `render.yaml`
   - Creará automáticamente:
     - Web Service (Node.js)
     - PostgreSQL Database
   - Configurará las variables de entorno automáticamente

4. **Configurar variables de entorno en Render**
   - Ve al dashboard de tu servicio en Render
   - En "Environment", configura:
     - `ADMIN_USERNAME`: Tu usuario admin
     - `ADMIN_PASSWORD`: Tu contraseña segura
     - `ADMIN_EMAIL`: Tu email
     - `JWT_SECRET`: Un secreto muy largo y seguro
     - `LICENSE_SECRET_KEY`: Un secreto muy largo y seguro

5. **Obtener la URL de la base de datos**
   - Render configurará automáticamente `DATABASE_URL`
   - No necesitas configurarla manualmente

6. **Acceder al panel administrativo**
   - Render te proporcionará una URL como: `https://tu-app.onrender.com`
   - Usa esa URL en la configuración de la extensión

### Opción 2: Despliegue Manual en Render

1. **Crear Web Service**
   - En Render, crea un nuevo "Web Service"
   - Conecta tu repositorio de GitHub
   - Configura:
     - Runtime: Node
     - Build Command: `npm install`
     - Start Command: `node server.js`

2. **Crear PostgreSQL Database**
   - En Render, crea un nuevo "PostgreSQL"
   - Configura:
     - Database Name: `streetotp_licenses`
     - User: `streetotp_user`

3. **Conectar Web Service con Database**
   - En el Web Service, ve a "Environment"
   - Agrega variable: `DATABASE_URL`
   - Render te proporcionará la URL de conexión

4. **Configurar variables de entorno**
   - Agrega las mismas variables que en la opción 1

5. **Desplegar**
   - Render desplegará automáticamente
   - Espera a que el build termine

## Uso

### Acceder al Panel Administrativo

1. Abre tu navegador y ve a la URL de tu servidor
   - Local: `http://localhost:3000`
   - Render: `https://tu-app.onrender.com`
2. Ingresa las credenciales configuradas
3. Verás el dashboard con estadísticas

### Crear una Licencia

1. Ve a la sección "Licencias"
2. Haz clic en "Crear Licencia"
3. Selecciona el tipo de licencia:
   - **1 Mes**: Vence en 30 días
   - **1 Año**: Vence en 365 días
   - **Sin Límite**: No expira nunca
4. Opcionalmente, ingresa el email del usuario
5. Haz clic en "Crear Licencia"
6. La clave de licencia se generará y podrás copiarla

### Gestionar Solicitudes

1. Ve a la sección "Solicitudes"
2. Verás las solicitudes pendientes de usuarios
3. Puedes aprobar (crea una licencia automáticamente) o rechazar solicitudes

### Ver Auditoría

1. Ve a la sección "Auditoría"
2. Verás un registro completo de todas las acciones realizadas en el sistema

## API Endpoints

### Autenticación

- `POST /api/auth/login` - Iniciar sesión
- `GET /api/auth/verify` - Verificar token

### Licencias

- `POST /api/licenses` - Crear licencia (requiere autenticación)
- `GET /api/licenses` - Obtener todas las licencias (requiere autenticación)
- `GET /api/licenses/:id` - Obtener licencia específica (requiere autenticación)
- `PUT /api/licenses/:id` - Actualizar licencia (requiere autenticación)
- `DELETE /api/licenses/:id` - Eliminar licencia (requiere autenticación)
- `POST /api/licenses/validate` - Validar licencia (para extensión)
- `POST /api/licenses/activate` - Activar licencia (para extensión)

### Solicitudes

- `POST /api/license-requests` - Crear solicitud de licencia
- `GET /api/license-requests` - Obtener solicitudes (requiere autenticación)
- `PUT /api/license-requests/:id` - Actualizar solicitud (requiere autenticación)

### Dashboard

- `GET /api/dashboard/stats` - Obtener estadísticas (requiere autenticación)

### Auditoría

- `GET /api/audit-log` - Obtener registro de auditoría (requiere autenticación)

## Configurar la Extensión

Para conectar la extensión StreetOTP con este servidor:

1. Abre la extensión en Chrome
2. Ve a la pestaña "Configuración"
3. En "URL del Servidor de Licencias", ingresa:
   - Local: `http://localhost:3000`
   - Render: `https://tu-app.onrender.com`
4. Haz clic en "Guardar Configuración"
5. Activa una licencia con una clave generada desde el panel administrativo

## Seguridad

### Medidas de Seguridad Implementadas

1. **Autenticación JWT**: Tokens seguros con expiración de 24 horas
2. **Rate Limiting**: Límite de 100 solicitudes por IP cada 15 minutos
3. **Helmet**: Headers de seguridad HTTP
4. **Bcrypt**: Hashing de contraseñas con 12 rounds
5. **CORS**: Control de acceso cruzado
6. **Auditoría**: Registro completo de todas las acciones
7. **Validación de Inputs**: Sanitización de todos los datos
8. **PostgreSQL**: Base de datos segura en producción
9. **SSL**: HTTPS automático en Render.com

### Recomendaciones de Seguridad

1. **Cambiar credenciales por defecto**: Modifica inmediatamente las credenciales
2. **Usar HTTPS**: Render proporciona HTTPS automáticamente
3. **Firewall**: Render proporciona firewall automático
4. **Backups**: Render realiza backups automáticos de PostgreSQL
5. **Monitoreo**: Monitorea los logs de auditoría regularmente
6. **Actualizaciones**: Mantén Node.js y dependencias actualizadas

## Notificaciones de Vencimiento

El sistema incluye un cron job que se ejecuta diariamente a las 9 AM para:

1. Identificar licencias que expiran en 7 días
2. Marcar licencias expiradas como "expired"
3. (Opcional) Enviar notificaciones por email

Para habilitar notificaciones por email, configura las variables de entorno:

```
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=tu_email@gmail.com
EMAIL_PASSWORD=tu_app_password
EMAIL_FROM=StreetOTP License System <noreply@streetotp.com>
```

## Estructura del Proyecto

```
StreetOTP-License-Server/
├── public/
│   ├── index.html           # Panel administrativo HTML
│   ├── styles.css           # Estilos del panel
│   └── app.js               # Lógica del panel
├── .env.example             # Ejemplo de variables de entorno
├── .gitignore               # Archivos ignorados por Git
├── render.yaml              # Configuración de Render.com
├── package.json             # Dependencias
├── server.js                # Servidor principal
└── README.md               # Este archivo
```

## Solución de Problemas

### El servidor no inicia

- Verifica que Node.js esté instalado: `node --version`
- Verifica que el puerto esté disponible
- Revisa los logs de error en la consola

### No puedo iniciar sesión

- Verifica las credenciales en las variables de entorno
- Asegúrate de haber reiniciado el servidor después de cambiar credenciales
- Revisa si hay errores en la consola del servidor

### La extensión no valida licencias

- Verifica que la URL del servidor esté correcta en la configuración de la extensión
- Asegúrate de que el servidor esté ejecutándose
- Revisa los logs de auditoría en el panel administrativo

### Error de conexión a PostgreSQL en Render

- Verifica que `DATABASE_URL` esté configurada correctamente
- Asegúrate de que la base de datos esté creada en Render
- Revisa los logs del servicio en Render

## Desarrollo

### Modo de Desarrollo

Para desarrollo con auto-reload:

```bash
npm install -g nodemon
npm run dev
```

### Base de Datos

- **Desarrollo local**: SQLite en `database/licenses.db`
- **Producción**: PostgreSQL en Render.com

## Licencia

Este proyecto es parte de StreetOTP y está protegido por derechos de autor.

## Soporte

Para soporte técnico, contacta a: algenis2506@gmail.com
