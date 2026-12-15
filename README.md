# 📖 LetraAmiga

**Cuaderno web interactivo *mobile-first* sin temporizadores ni penalizaciones, diseñado para que niñas y niños de 4 a 9 años con dislexia practiquen la conciencia fonológica, discriminación de letras simétricas y segmentación silábica a su propio ritmo.**

**Combina ejercicios lúdicos accesibles, narración adaptativa con Amazon Polly y orientaciones pedagógicas generadas con IA (Amazon Bedrock) para acompañar a familias y docentes.**

---

## 🎯 El problema que resuelve

Cerca del **10 % de la población en edad escolar presenta dislexia**, enfrentando dificultades frecuentes en conciencia fonológica, discriminación de letras simétricas (`b/d`, `p/q`) y segmentación silábica. Sin embargo, la mayoría de las plataformas educativas infantiles utilizan cronómetros, sistemas de vidas y penalizaciones que aumentan la ansiedad ante el error. Además, muchas interfaces resultan visualmente saturadas, dependen de conexión permanente y carecen de herramientas claras que orienten a madres, padres y docentes sin emitir diagnósticos clínicos.

**LetraAmiga** transforma la práctica de la lectura en una experiencia tranquila y accesible mediante:
* **Juego libre de estrés:** Sin relojes, vidas ni castigos por equivocarse.
* **Accesibilidad integral:** Tipografía *Lexend*, papel cálido de bajo deslumbramiento, modo oscuro, espaciado adaptado a dislexia, pictogramas SVG y modo *offline-first*.
* **Escucha adaptativa:** Síntesis de voz a dos velocidades (*Normal* y *Despacito*) mediante Amazon Polly y SSML (con respaldo local mediante `Web Speech API`).
* **Acompañamiento a adultos:** Dossier pedagógico para familia y aula con indicadores cualitativos, actividades sugeridas en casa sin pantallas, exportación a PDF y orientación asistida por IA generativa (Amazon Nova Lite).

---

## 📱 Vista previa de la aplicación

A continuación se muestran las vistas principales del cuaderno interactivo en funcionamiento:

| Portada Editorial | Selección de Etapa | Sendero de Lectura | Elige a tu compañero |
| :---: | :---: | :---: | :---: |
| ![Portada Editorial](docs/screenshots/portada.jpg) | ![Selección de Etapa](docs/screenshots/etapas.jpg) | ![Sendero de Lectura](docs/screenshots/sendero-lectura.jpg) | ![Elige a tu compañero](docs/screenshots/elige-companero.jpg) |
| *Bienvenida al cuaderno fonológico sin cronómetros ni castigos.* | *Adaptación por edad: Etapa Semilla (4–6 años) y Etapa Explorador (7–9 años).* | *Recorrido libre por las 4 estaciones fonológicas con Bacon.* | *Selección de guía ilustrado en SVG: Bacon, Luna, Sol, Nube y Ámbar.* |

| Estación 01 · Burbuja de Sonidos | Estación 02 · Eco de Rimas | Estación 03 · Espejo de Letras | Estación 04 · Tren de Sílabas |
| :---: | :---: | :---: | :---: |
| ![Estación 01 · Burbuja de Sonidos](docs/screenshots/estacion-01.jpg) | ![Estación 02 · Eco de Rimas](docs/screenshots/estacion-02.jpg) | ![Estación 03 · Espejo de Letras](docs/screenshots/estacion-03.jpg) | ![Estación 04 · Tren de Sílabas](docs/screenshots/estacion-04.jpg) |
| *Identificación de sonido inicial (`SOL`) con audio Normal o Despacito.* | *Asociación auditiva y visual de rimas (`GATO` / `Pato`) con pistas.* | *Discriminación tranquila de letras espejo (`b/d`, `p/q`) sin prisas.* | *Construcción y segmentación silábica enganchando vagones en la vía.* |

| Vestidor de Compañeros | Reporte para Familia y Aula | Progreso | Orientación |
| :---: | :---: | :---: | :---: |
| ![Vestidor de Compañeros](docs/screenshots/vestidor.jpg) | ![Reporte para Familia y Aula](docs/screenshots/reporte.jpg) | ![Progreso](docs/screenshots/progreso.jpg) | ![Orientación](docs/screenshots/orientacion.jpg) |
| *Recompensas sin prisa para personalizar a Bacon y los demás compañeros.* | *Patrones observados y actividades prácticas sin pantallas para casa.* | *Indicadores cualitativos por estación fonológica y guardado en DynamoDB.* | *Orientación pedagógica generada con IA mediante Amazon Bedrock (Nova Lite).* |

---

## 🏗️ Arquitectura y Estructura del Proyecto

El proyecto sigue una arquitectura **serverless en AWS** desacoplada en frontend estático y backend basado en infraestructura como código (AWS SAM):

```text
Bac0nCode/
├── amplify.yml                              # Build spec para AWS Amplify Hosting (publica frontend/)
├── amplify.jsonc                            # Configuración de despliegue en Amplify
├── customHttp.yml                           # Cabeceras de seguridad HTTP y caché para Amplify
├── .env.example                             # Plantilla de variables de entorno (sin secretos)
├── scripts/
│   └── amplify-build.mjs                    # Script de empaquetado e inyección de variables en Amplify
├── frontend/                                # Aplicación web estática mobile-first
│   ├── index.html                           # Marcado semántico, <dialog> y <details>
│   ├── styles.css                           # Sistema visual editorial, temas claro/oscuro y Lexend
│   ├── config.js                            # Configuración runtime (API_BASE_URL inyectado en build)
│   ├── aws-api.js                           # Cliente HTTP para Polly, DynamoDB y Bedrock (con caché)
│   ├── svgs.js                              # Personajes (Bacon, Luna, Sol, Nube, Ámbar) y 30 pictogramas
│   ├── data.js                              # Banco de 20 retos fonológicos y datos de prueba
│   └── app.js                               # Estado, voz (Polly + fallback), navegación y dossier
├── backend/                                 # Infraestructura y funciones Serverless (AWS SAM + Node.js 22)
│   ├── template.yaml                        # Plantilla SAM: HTTP API, 3 Lambdas, DynamoDB e IAM
│   ├── samconfig.toml.example               # Plantilla para `sam deploy`
│   ├── events/                              # Payloads de ejemplo para `sam local invoke`
│   └── src/
│       ├── package.json                     # Dependencias AWS SDK v3 (ESM, Node.js 22)
│       ├── lib/http.mjs                     # Helpers compartidos de respuesta JSON y CORS
│       └── functions/
│           ├── speak/index.mjs              # Lambda -> Amazon Polly (SSML normal/lento, voz Mia)
│           ├── sessions/index.mjs           # Lambda -> Amazon DynamoDB + /api/health
│           └── analyze/index.mjs            # Lambda -> Amazon Bedrock (Amazon Nova Lite)
└── docs/
    ├── architecture.md                      # Diagrama de arquitectura, contratos de API y seguridad IAM
    └── screenshots/                         # Capturas móviles de la aplicación
```

### Servicios de AWS utilizados
* **AWS Amplify Hosting:** Publicación del frontend y despliegue continuo desde GitHub.
* **Amazon API Gateway (HTTP API):** Exposición segura de endpoints REST hacia el frontend.
* **AWS Lambda (Node.js 22):** Ejecución serverless de `speak`, `sessions` y `analyze`.
* **Amazon Polly:** Síntesis de voz en español (`Mia`, motor *standard*) con control SSML de velocidad normal y lenta.
* **Amazon DynamoDB:** Persistencia de sesiones de aprendizaje (`LetraAmigaSesiones`).
* **Amazon Bedrock:** Generación de recomendaciones pedagógicas personalizadas con **Amazon Nova Lite** (`us.amazon.nova-lite-v1:0`).
* **AWS SAM, CloudFormation, IAM y CloudWatch:** Provisionamiento automatizado, permisos de mínimo privilegio y monitoreo.

---

## 🚀 Despliegue en AWS (Paso a paso)

### Prerrequisitos
Asegúrate de tener instaladas y configuradas las siguientes herramientas junto con credenciales activas de AWS (`aws configure`):

```bash
aws --version
sam --version
node --version   # Node.js 22 recomendado
git --version
```

> ⚠️ **Importante:** Antes de desplegar el backend, verifica el acceso al modelo **Amazon Nova Lite** (`us.amazon.nova-lite-v1:0`) en la consola de **Amazon Bedrock** dentro de la región elegida (por ejemplo, `us-east-2` o `us-east-1`).

### Paso 1: Clonar el repositorio
```bash
git clone https://github.com/liliana-gs/Bac0nCode.git
cd Bac0nCode
```

### Paso 2: Construir y desplegar el Backend con AWS SAM
Navega a la carpeta del backend, compila la aplicación serverless e inicia el despliegue guiado:

```bash
cd backend
sam build
sam deploy --guided
```

Introduce los siguientes parámetros cuando el asistente los solicite:

| Parámetro | Valor recomendado |
| :--- | :--- |
| **Stack Name** | `letra-amiga-backend` |
| **AWS Region** | `us-east-2` *(o `us-east-1`)* |
| **Parameter StageName** | `prod` |
| **Parameter AllowedOrigin** | `*` *(restringir a la URL de Amplify tras el despliegue)* |
| **Parameter PollyVoiceId** | `Mia` |
| **Parameter BedrockModelId** | `us.amazon.nova-lite-v1:0` |
| **Parameter SessionsTableName** | `LetraAmigaSesiones` |
| **Confirm changes before deploy** | `Y` |
| **Allow SAM CLI IAM role creation** | `Y` |
| **Disable rollback** | `N` |
| **Save arguments to configuration file** | `Y` |

Al finalizar, copia la **URL base de API Gateway** (`ApiBaseUrl`) que aparece en la sección `Outputs` de CloudFormation (por ejemplo: `https://xxxxxxxxxx.execute-api.us-east-2.amazonaws.com/prod`).

### Paso 3: Verificar el funcionamiento del Backend
Comprueba que la API responde correctamente mediante el endpoint de salud:

```bash
curl https://<TU-API-ID>.execute-api.us-east-2.amazonaws.com/prod/api/health
```

### Paso 4: Desplegar el Frontend en AWS Amplify
1. Ingresa a la consola de **AWS Amplify** y selecciona **Create new app** → **GitHub**.
2. Conecta tu repositorio (`Bac0nCode`) y selecciona la rama `main`.
3. Amplify detectará automáticamente el archivo `amplify.yml` y el script `scripts/amplify-build.mjs`.
4. En **Environment variables**, agrega la URL de tu API desplegada en el Paso 2:
   * `API_BASE_URL` = `https://<TU-API-ID>.execute-api.us-east-2.amazonaws.com/prod`
5. Haz clic en **Save and deploy**. Una vez completado el build, abre la URL generada por Amplify y verifica la síntesis de voz, el guardado de progreso y la generación de orientación con IA.

### Paso 5: Restringir CORS en producción (Opcional recomendado)
Una vez obtenida la URL pública de Amplify, actualiza el parámetro `AllowedOrigin` en el stack de backend:

```bash
cd backend
sam deploy --parameter-overrides AllowedOrigin=https://<TU-APP>.amplifyapp.com
```

---

## 👥 Equipo / Autores

Proyecto desarrollado para el **Hackathon AWS x Código Facilito** por:

* **Liliana Gómez Santiago [@liligs.it]**
* **Fernando Rodríguez López [@jaiba.dev]**
* **Leonardo Jesús Castro Sandoval [@lnrd.css]**
* **Francisco Frías [@Teker_Code.py]**

---

## 📄 Nota Pedagógica

*LetraAmiga acompaña la práctica fonológica mediante el juego libre de estrés. Las métricas y recomendaciones generadas por inteligencia artificial tienen fines exclusivamente orientativos para familias y docentes, y **no sustituyen una valoración clínica o psicopedagógica profesional**.*
