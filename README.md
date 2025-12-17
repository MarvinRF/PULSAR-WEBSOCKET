# 🏥 Patient Monitoring Backend - NestJS

Sistema backend completo para monitoramento de pacientes em tempo real, desenvolvido em NestJS com WebSocket nativo. Recebe dados de agentes Jason via WebSocket, processa, valida e transmite ao frontend React.

---

## 📋 Índice

1. [Visão Geral](#-visão-geral)
2. [Arquitetura](#-arquitetura)
3. [Requisitos](#-requisitos)
4. [Instalação](#-instalação)
5. [Configuração](#-configuração)
6. [Execução](#-execução)
7. [Endpoints](#-endpoints)
   - [WebSocket Ingest](#websocket-ingest-jason--backend)
   - [WebSocket Live](#websocket-live-backend--frontend)
   - [REST API](#rest-api)
8. [DTOs e Validação](#-dtos-e-validação)
9. [Estrutura do Projeto](#-estrutura-do-projeto)
10. [Fluxo de Dados](#-fluxo-de-dados)
11. [Redis Pub/Sub](#-redis-pubsub-opcional)
12. [Logs](#-logs)
13. [Testes](#-testes)
14. [Exemplos de Uso](#-exemplos-de-uso)
15. [Troubleshooting](#-troubleshooting)
16. [Roadmap](#-roadmap)

---

## 🎯 Visão Geral

### Propósito

Este backend foi projetado para:

- **Receber** dados de sinais vitais enviados por agentes Jason em tempo real
- **Validar** e transformar os dados recebidos usando DTOs rigorosos
- **Armazenar** estado atual e histórico dos pacientes em memória
- **Transmitir** atualizações instantâneas ao frontend via WebSocket
- **Expor** API REST para consultas síncronas

### Características Principais

| Recurso | Descrição |
|---------|-----------|
| 🔌 **WebSocket Nativo** | Sem Socket.IO, usa `@nestjs/platform-ws` puro |
| ✅ **Validação Rigorosa** | DTOs com `class-validator` para todos os campos |
| 💾 **Armazenamento em Memória** | Estado atual + histórico por paciente |
| 📡 **Broadcast em Tempo Real** | Múltiplos clientes frontend simultâneos |
| 🔴 **Redis Pub/Sub** | Opcional, isolado e desativável |
| 📊 **Logs Profissionais** | Rastreamento completo de todas as operações |
| 🏗️ **Escalável** | Preparado para escala horizontal futura |

---

## 🏗️ Arquitetura

### Diagrama de Fluxo

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              ARQUITETURA GERAL                              │
└─────────────────────────────────────────────────────────────────────────────┘

   ┌──────────────┐          ┌──────────────────────────────────────────────┐
   │              │          │              NESTJS BACKEND                  │
   │    JASON     │          │                                              │
   │   AGENTS     │─────────▶│  ┌────────────────────────────────────────┐  │
   │              │   WS     │  │         INGEST GATEWAY                 │  │
   │  (Múltiplos) │ /ingest  │  │    ws://localhost:3000/ingest          │  │
   │              │          │  │                                        │  │
   └──────────────┘          │  │  • Recebe JSON dos agentes             │  │
                             │  │  • Valida com class-validator          │  │
                             │  │  • Transforma dados                    │  │
                             │  │  • Confirma recebimento (ACK)          │  │
                             │  └────────────────┬───────────────────────┘  │
                             │                   │                          │
                             │                   ▼                          │
                             │  ┌────────────────────────────────────────┐  │
                             │  │         PATIENTS SERVICE               │  │
                             │  │                                        │  │
                             │  │  • Armazena estado atual (Map)         │  │
                             │  │  • Mantém histórico (100 registros)    │  │
                             │  │  • Processa scores e riscos            │  │
                             │  │  • Calcula estatísticas                │  │
                             │  └────────────────┬───────────────────────┘  │
                             │                   │                          │
                             │         ┌─────────┴─────────┐                │
                             │         │                   │                │
                             │         ▼                   ▼                │
                             │  ┌─────────────┐     ┌─────────────────┐     │
                             │  │   REDIS     │     │   BROADCAST     │     │
                             │  │  SERVICE    │     │    GATEWAY      │     │
                             │  │ (opcional)  │     │  /live          │     │
                             │  │             │     │                 │     │
                             │  │ • Pub/Sub   │     │ • Múltiplos     │     │
                             │  │ • Relay     │     │   clientes      │     │
                             │  └─────────────┘     │ • Alertas       │     │
                             │                      │ • Histórico     │     │
                             │                      └────────┬────────┘     │
                             │                               │              │
                             │  ┌────────────────────────────┼───────────┐  │
                             │  │      REST CONTROLLER       │           │  │
                             │  │   /patients/*              │           │  │
                             │  │                            │           │  │
                             │  │  • GET /latest             │           │  │
                             │  │  • GET /high-risk          │           │  │
                             │  │  • GET /:id                │           │  │
                             │  │  • GET /:id/history        │           │  │
                             │  └────────────────────────────┼───────────┘  │
                             │                               │              │
                             └───────────────────────────────┼──────────────┘
                                                             │
                                                             ▼
                                               ┌─────────────────────────┐
                                               │                         │
                                               │    FRONTEND REACT       │
                                               │                         │
                                               │  • Dashboard tempo real │
                                               │  • Alertas visuais      │
                                               │  • Gráficos históricos  │
                                               │  • Múltiplas instâncias │
                                               │                         │
                                               └─────────────────────────┘
```

### Padrões de Design Utilizados

1. **Gateway Pattern**: Separação de gateways para ingestão e broadcast
2. **Service Layer**: Lógica de negócios isolada em services
3. **DTO Pattern**: Objetos de transferência de dados com validação
4. **Repository Pattern (in-memory)**: Armazenamento abstraído em service
5. **Pub/Sub Pattern**: Redis opcional para comunicação assíncrona
6. **Singleton Pattern**: Services globais compartilhados

---

## 📦 Requisitos

### Obrigatórios

| Tecnologia | Versão Mínima | Descrição |
|------------|---------------|-----------|
| Node.js | 18.x+ | Runtime JavaScript |
| npm | 9.x+ | Gerenciador de pacotes |
| TypeScript | 5.x+ | Linguagem de programação |

### Opcionais

| Tecnologia | Versão | Descrição |
|------------|--------|-----------|
| Redis | 7.x+ | Pub/Sub para escala horizontal |
| Docker | 24.x+ | Containerização |
| wscat | Latest | Teste de WebSockets |

---

## 🚀 Instalação

### 1. Clone ou copie os arquivos

```bash
# Se os arquivos estão em um projeto Lovable
cp -r backend-nestjs /seu/diretorio/destino

# Ou clone de um repositório
git clone <repo-url>
cd backend-nestjs
```

### 2. Instale as dependências

```bash
npm install
```

### 3. Verifique a instalação

```bash
npm run build
```

Se o build completar sem erros, a instalação foi bem-sucedida.

---

## ⚙️ Configuração

### Variáveis de Ambiente

Copie o arquivo de exemplo e configure:

```bash
cp .env.example .env
```

#### Tabela de Variáveis

| Variável | Tipo | Padrão | Obrigatório | Descrição |
|----------|------|--------|-------------|-----------|
| `PORT` | number | `3000` | Não | Porta do servidor HTTP/WS |
| `REDIS_ENABLED` | boolean | `false` | Não | Ativa/desativa Redis Pub/Sub |
| `REDIS_HOST` | string | `localhost` | Se Redis ativo | Host do servidor Redis |
| `REDIS_PORT` | number | `6379` | Se Redis ativo | Porta do Redis |
| `REDIS_PASSWORD` | string | - | Não | Senha do Redis (se configurado) |
| `LOG_LEVEL` | string | `debug` | Não | Nível de log (debug, log, warn, error) |

#### Exemplo de `.env` para Desenvolvimento

```env
PORT=3000
REDIS_ENABLED=false
LOG_LEVEL=debug
```

#### Exemplo de `.env` para Produção

```env
PORT=3000
REDIS_ENABLED=true
REDIS_HOST=redis.seu-servidor.com
REDIS_PORT=6379
REDIS_PASSWORD=sua_senha_segura
LOG_LEVEL=log
```

---

## 🏃 Execução

### Modo Desenvolvimento (com hot reload)

```bash
npm run start:dev
```

Saída esperada:
```
[Nest] LOG [NestFactory] Starting Nest application...
[Nest] LOG [Bootstrap] 🚀 Servidor rodando em http://localhost:3000
[Nest] LOG [Bootstrap] 📡 WebSocket Ingest: ws://localhost:3000/ingest
[Nest] LOG [Bootstrap] 📡 WebSocket Live: ws://localhost:3000/live
[Nest] LOG [Bootstrap] 🔗 REST API: http://localhost:3000/patients/latest
[Nest] LOG [IngestGateway] 🚀 Ingest Gateway inicializado em /ingest
[Nest] LOG [BroadcastGateway] 🚀 Broadcast Gateway inicializado em /live
[Nest] LOG [RedisService] ⏸️ Redis desativado (REDIS_ENABLED !== "true")
```

### Modo Debug

```bash
npm run start:debug
```

### Modo Produção

```bash
# Build
npm run build

# Executar
npm run start:prod
```

### Com Docker (futuro)

```bash
# Build da imagem
docker build -t patient-monitoring-backend .

# Executar
docker run -p 3000:3000 patient-monitoring-backend
```

---

## 📡 Endpoints

### WebSocket Ingest (Jason → Backend)

**URL:** `ws://localhost:3000/ingest`

Este gateway recebe dados dos agentes Jason e os processa.

#### Formato da Mensagem de Entrada

O Jason deve enviar JSON no seguinte formato:

```json
{
  "patient": "p8",
  "sample": 1,
  "profile": "unstable",
  "hr": 121,
  "rr": 34,
  "temp": 38.8,
  "spo2": 88,
  "sbp": 86,
  "dbp": 45,
  "avpu": "u",
  "score": 3,
  "risk": "high",
  "timestamp": "2025-12-17T12:00:00Z",
  "notification": "Avaliação médica imediata em até 5 minutos."
}
```

#### Campos do Payload

| Campo | Tipo | Obrigatório | Validação | Descrição |
|-------|------|-------------|-----------|-----------|
| `patient` | string | ✅ | - | ID único do paciente (ex: "p1", "p8") |
| `sample` | number | ✅ | Min: 1 | Número sequencial da amostra |
| `profile` | string | ✅ | `stable`, `unstable`, `critical` | Perfil de estabilidade |
| `hr` | number | ✅ | 0-300 | Heart Rate - Frequência cardíaca (bpm) |
| `rr` | number | ✅ | 0-100 | Respiratory Rate - Frequência respiratória (rpm) |
| `temp` | number | ✅ | 30-45 | Temperatura corporal (°C) |
| `spo2` | number | ✅ | 0-100 | Saturação de oxigênio (%) |
| `sbp` | number | ✅ | 0-300 | Systolic Blood Pressure - Pressão sistólica (mmHg) |
| `dbp` | number | ✅ | 0-200 | Diastolic Blood Pressure - Pressão diastólica (mmHg) |
| `avpu` | string | ✅ | `a`, `v`, `p`, `u` | Escala AVPU (Alert, Voice, Pain, Unresponsive) |
| `score` | number | ✅ | 0-10 | Score clínico (NEWS/MEWS) |
| `risk` | string | ✅ | `low`, `medium`, `high`, `critical` | Nível de risco calculado |
| `timestamp` | string | ✅ | ISO 8601 | Data/hora da coleta |
| `notification` | string | ❌ | - | Mensagem de notificação opcional |

#### Respostas do Gateway

**Sucesso (ACK):**
```json
{
  "type": "ack",
  "status": "success",
  "patientId": "p8",
  "sample": 1,
  "timestamp": "2025-12-17T12:00:01Z"
}
```

**Erro de Validação:**
```json
{
  "type": "error",
  "status": "failed",
  "message": "Validação falhou: hr must not be greater than 300",
  "timestamp": "2025-12-17T12:00:01Z"
}
```

**Confirmação de Conexão:**
```json
{
  "type": "connection",
  "status": "connected",
  "message": "Conectado ao gateway de ingestão",
  "timestamp": "2025-12-17T12:00:00Z"
}
```

---

### WebSocket Live (Backend → Frontend)

**URL:** `ws://localhost:3000/live`

Este gateway transmite atualizações em tempo real para o frontend.

#### Tipos de Mensagens Recebidas pelo Frontend

**1. Atualização de Paciente (`patient_update`):**
```json
{
  "type": "patient_update",
  "data": {
    "id": "p8",
    "risk": "high",
    "score": 3,
    "profile": "unstable",
    "sample": 1,
    "vitals": {
      "hr": 121,
      "rr": 34,
      "temp": 38.8,
      "spo2": 88,
      "sbp": 86,
      "dbp": 45,
      "avpu": "u"
    },
    "timestamp": "2025-12-17T12:00:00Z",
    "notification": "Avaliação médica imediata em até 5 minutos."
  },
  "timestamp": "2025-12-17T12:00:01Z"
}
```

**2. Alerta de Paciente (`patient_alert`):**

Enviado automaticamente quando `risk` é `high` ou `critical`:
```json
{
  "type": "patient_alert",
  "data": {
    "id": "p8",
    "risk": "critical",
    "score": 5,
    "...": "..."
  },
  "timestamp": "2025-12-17T12:00:01Z"
}
```

**3. Histórico (`history`):**
```json
{
  "type": "history",
  "data": [
    { "id": "p8", "sample": 1, "...": "..." },
    { "id": "p8", "sample": 2, "...": "..." },
    { "id": "p8", "sample": 3, "...": "..." }
  ],
  "timestamp": "2025-12-17T12:00:01Z"
}
```

**4. Confirmação de Conexão (`connection`):**
```json
{
  "type": "connection",
  "data": [],
  "timestamp": "2025-12-17T12:00:00Z"
}
```

#### Comandos que o Frontend pode Enviar

**1. Solicitar Estado Atual:**
```json
{
  "event": "get_current_state"
}
```

**2. Solicitar Histórico de Paciente:**
```json
{
  "event": "get_history",
  "data": {
    "patientId": "p8",
    "limit": 50
  }
}
```

**3. Subscrever a Paciente Específico:**
```json
{
  "event": "subscribe_patient",
  "data": {
    "patientId": "p8"
  }
}
```

---

### REST API

#### `GET /patients/latest`

Retorna o estado mais recente de todos os pacientes monitorados.

**Request:**
```http
GET /patients/latest HTTP/1.1
Host: localhost:3000
```

**Response:**
```json
{
  "patients": [
    {
      "id": "p8",
      "risk": "critical",
      "score": 5,
      "profile": "critical",
      "sample": 15,
      "vitals": {
        "hr": 145,
        "rr": 38,
        "temp": 39.2,
        "spo2": 82,
        "sbp": 78,
        "dbp": 42,
        "avpu": "p"
      },
      "timestamp": "2025-12-17T12:15:00Z"
    },
    {
      "id": "p3",
      "risk": "high",
      "score": 3,
      "profile": "unstable",
      "sample": 8,
      "vitals": {
        "hr": 110,
        "rr": 28,
        "temp": 38.5,
        "spo2": 90,
        "sbp": 95,
        "dbp": 55,
        "avpu": "v"
      },
      "timestamp": "2025-12-17T12:14:30Z"
    },
    {
      "id": "p1",
      "risk": "low",
      "score": 0,
      "profile": "stable",
      "sample": 12,
      "vitals": {
        "hr": 72,
        "rr": 16,
        "temp": 36.8,
        "spo2": 98,
        "sbp": 120,
        "dbp": 80,
        "avpu": "a"
      },
      "timestamp": "2025-12-17T12:14:00Z"
    }
  ],
  "count": 3,
  "timestamp": "2025-12-17T12:15:30Z"
}
```

**Ordenação:** Pacientes são ordenados por risco (critical > high > medium > low).

---

#### `GET /patients/high-risk`

Retorna apenas pacientes com risco `high` ou `critical`.

**Request:**
```http
GET /patients/high-risk HTTP/1.1
Host: localhost:3000
```

**Response:**
```json
{
  "patients": [
    {
      "id": "p8",
      "risk": "critical",
      "score": 5,
      "...": "..."
    },
    {
      "id": "p3",
      "risk": "high",
      "score": 3,
      "...": "..."
    }
  ],
  "count": 2
}
```

---

#### `GET /patients/stats`

Retorna estatísticas gerais do monitoramento.

**Request:**
```http
GET /patients/stats HTTP/1.1
Host: localhost:3000
```

**Response:**
```json
{
  "totalPatients": 10,
  "byRisk": {
    "low": 4,
    "medium": 3,
    "high": 2,
    "critical": 1
  },
  "byProfile": {
    "stable": 5,
    "unstable": 3,
    "critical": 2
  }
}
```

---

#### `GET /patients/:id`

Retorna o estado atual de um paciente específico.

**Request:**
```http
GET /patients/p8 HTTP/1.1
Host: localhost:3000
```

**Response (200 OK):**
```json
{
  "id": "p8",
  "risk": "high",
  "score": 3,
  "profile": "unstable",
  "sample": 15,
  "vitals": {
    "hr": 121,
    "rr": 34,
    "temp": 38.8,
    "spo2": 88,
    "sbp": 86,
    "dbp": 45,
    "avpu": "u"
  },
  "timestamp": "2025-12-17T12:00:00Z"
}
```

**Response (404 Not Found):**
```json
{
  "message": "Paciente p99 não encontrado",
  "code": "PATIENT_NOT_FOUND"
}
```

---

#### `GET /patients/:id/history`

Retorna o histórico de amostras de um paciente.

**Request:**
```http
GET /patients/p8/history?limit=10 HTTP/1.1
Host: localhost:3000
```

**Query Parameters:**

| Parâmetro | Tipo | Obrigatório | Descrição |
|-----------|------|-------------|-----------|
| `limit` | number | Não | Número máximo de registros (padrão: todos) |

**Response:**
```json
{
  "patientId": "p8",
  "history": [
    {
      "id": "p8",
      "sample": 6,
      "risk": "medium",
      "score": 2,
      "vitals": { "...": "..." },
      "timestamp": "2025-12-17T11:55:00Z"
    },
    {
      "id": "p8",
      "sample": 7,
      "risk": "high",
      "score": 3,
      "vitals": { "...": "..." },
      "timestamp": "2025-12-17T11:57:00Z"
    },
    {
      "id": "p8",
      "sample": 8,
      "risk": "high",
      "score": 3,
      "vitals": { "...": "..." },
      "timestamp": "2025-12-17T12:00:00Z"
    }
  ],
  "count": 3
}
```

---

## 📝 DTOs e Validação

### PatientEventDto

DTO principal para eventos recebidos do Jason.

```typescript
export class PatientEventDto {
  @IsString()
  patient: string;

  @IsNumber()
  @Min(1)
  sample: number;

  @IsString()
  @IsIn(['stable', 'unstable', 'critical'])
  profile: PatientProfile;

  @IsNumber()
  @Min(0)
  @Max(300)
  hr: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  rr: number;

  @IsNumber()
  @Min(30)
  @Max(45)
  temp: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  spo2: number;

  @IsNumber()
  @Min(0)
  @Max(300)
  sbp: number;

  @IsNumber()
  @Min(0)
  @Max(200)
  dbp: number;

  @IsString()
  @IsIn(['a', 'v', 'p', 'u'])
  avpu: 'a' | 'v' | 'p' | 'u';

  @IsNumber()
  @Min(0)
  @Max(10)
  score: number;

  @IsString()
  @IsIn(['low', 'medium', 'high', 'critical'])
  risk: RiskLevel;

  @IsDateString()
  timestamp: string;

  @IsOptional()
  @IsString()
  notification?: string;
}
```

### VitalsDto

Objeto aninhado para sinais vitais.

```typescript
export class VitalsDto {
  hr: number;      // Heart Rate (bpm)
  rr: number;      // Respiratory Rate (rpm)
  temp: number;    // Temperature (°C)
  spo2: number;    // Oxygen Saturation (%)
  sbp: number;     // Systolic Blood Pressure (mmHg)
  dbp: number;     // Diastolic Blood Pressure (mmHg)
  avpu: 'a' | 'v' | 'p' | 'u';
}
```

### Tipos Enumerados

```typescript
// Níveis de risco clínico
type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

// Perfis de estabilidade
type PatientProfile = 'stable' | 'unstable' | 'critical';

// Escala AVPU
// a = Alert (Alerta)
// v = Voice (Responde à voz)
// p = Pain (Responde à dor)
// u = Unresponsive (Não responde)
```

### Validação em Ação

Quando uma mensagem inválida é recebida:

**Entrada inválida:**
```json
{
  "patient": "p8",
  "hr": 500,  // ❌ Excede máximo de 300
  "spo2": -5  // ❌ Abaixo do mínimo 0
}
```

**Resposta de erro:**
```json
{
  "type": "error",
  "status": "failed",
  "message": "Validação falhou: hr must not be greater than 300; spo2 must not be less than 0; sample must not be less than 1; ...",
  "timestamp": "2025-12-17T12:00:00Z"
}
```

---

## 📁 Estrutura do Projeto

```
backend-nestjs/
├── 📄 package.json           # Dependências e scripts
├── 📄 tsconfig.json          # Configuração TypeScript
├── 📄 nest-cli.json          # Configuração NestJS CLI
├── 📄 .env.example           # Exemplo de variáveis de ambiente
├── 📄 README.md              # Esta documentação
│
└── 📂 src/
    ├── 📄 main.ts            # Bootstrap da aplicação
    ├── 📄 app.module.ts      # Módulo raiz
    │
    ├── 📂 websocket/         # Gateways WebSocket
    │   ├── 📄 websocket.module.ts
    │   ├── 📄 ingest.gateway.ts      # WS: Jason → Backend
    │   └── 📄 broadcast.gateway.ts   # WS: Backend → Frontend
    │
    ├── 📂 patients/          # Módulo de pacientes
    │   ├── 📄 patients.module.ts
    │   ├── 📄 patients.service.ts    # Lógica de negócios
    │   ├── 📄 patients.controller.ts # REST API
    │   └── 📂 dto/
    │       └── 📄 patient-event.dto.ts
    │
    └── 📂 redis/             # Módulo Redis (opcional)
        ├── 📄 redis.module.ts
        └── 📄 redis.service.ts
```

### Descrição dos Arquivos

| Arquivo | Responsabilidade |
|---------|------------------|
| `main.ts` | Inicialização do servidor, configuração de CORS, validação global |
| `app.module.ts` | Importação de todos os módulos |
| `ingest.gateway.ts` | Recebe e valida dados do Jason |
| `broadcast.gateway.ts` | Envia dados para frontends conectados |
| `patients.service.ts` | Armazenamento em memória, processamento de eventos |
| `patients.controller.ts` | Endpoints REST para consulta |
| `patient-event.dto.ts` | DTOs com validação class-validator |
| `redis.service.ts` | Cliente Redis para Pub/Sub |

---

## 🔄 Fluxo de Dados

### Fluxo Completo de um Evento

```
1. Jason Agent
   │
   │  Coleta sinais vitais do paciente
   │  Calcula score e risco
   │  Formata JSON
   │
   ▼
2. WebSocket /ingest
   │
   │  Recebe JSON
   │  Transforma em PatientEventDto
   │  Valida com class-validator
   │  
   │  ❌ Inválido → Retorna erro ao Jason
   │  ✅ Válido → Continua
   │
   ▼
3. PatientsService
   │
   │  Converte para PatientResponseDto
   │  Atualiza estado atual (Map)
   │  Adiciona ao histórico
   │  Gera logs
   │
   ▼
4. RedisService (se ativo)
   │
   │  Publica em canal 'patient_update'
   │  Permite escala horizontal
   │
   ▼
5. BroadcastGateway
   │
   │  Envia 'patient_update' para todos os clientes
   │  Se risco alto/crítico → Envia 'patient_alert'
   │
   ▼
6. Frontend React
   │
   │  Atualiza dashboard em tempo real
   │  Exibe alertas visuais
   │  Atualiza gráficos
```

### Armazenamento em Memória

```typescript
// Estado atual: Map<patientId, PatientResponseDto>
patientsStore = Map {
  'p1' => { id: 'p1', risk: 'low', score: 0, ... },
  'p3' => { id: 'p3', risk: 'medium', score: 2, ... },
  'p8' => { id: 'p8', risk: 'high', score: 3, ... }
}

// Histórico: Map<patientId, PatientResponseDto[]>
patientsHistory = Map {
  'p1' => [ amostra1, amostra2, ..., amostra12 ],
  'p3' => [ amostra1, amostra2, ..., amostra8 ],
  'p8' => [ amostra1, amostra2, ..., amostra15 ]
}

// Limite: 100 amostras por paciente
```

---

## 🔴 Redis Pub/Sub (Opcional)

### Quando Usar Redis?

| Cenário | Redis Necessário? |
|---------|-------------------|
| Desenvolvimento local, um servidor | ❌ Não |
| Produção, um servidor | ❌ Não |
| Múltiplas instâncias do backend | ✅ Sim |
| Microserviços precisam dos dados | ✅ Sim |
| Alta disponibilidade com failover | ✅ Sim |

### Configuração

1. Inicie um servidor Redis:
```bash
docker run -d -p 6379:6379 redis:7-alpine
```

2. Configure o `.env`:
```env
REDIS_ENABLED=true
REDIS_HOST=localhost
REDIS_PORT=6379
```

3. Reinicie o backend

### Canais Utilizados

| Canal | Descrição |
|-------|-----------|
| `patient_update` | Publicado a cada novo evento de paciente |

### Exemplo de Subscriber Externo

```javascript
const redis = require('redis');

const subscriber = redis.createClient({ url: 'redis://localhost:6379' });
await subscriber.connect();

await subscriber.subscribe('patient_update', (message) => {
  const patientData = JSON.parse(message);
  console.log('Novo evento:', patientData);
});
```

---

## 📊 Logs

### Níveis de Log

| Nível | Emoji | Uso |
|-------|-------|-----|
| `log` | 📊 📥 📤 ✅ 🚀 🔗 | Operações normais |
| `warn` | ⚠️ 🚨 | Alertas (risco alto, Redis desconectado) |
| `error` | ❌ | Erros de validação, conexão |
| `debug` | 📋 | Detalhes internos |

### Exemplos de Log

**Inicialização:**
```
[Nest] LOG [Bootstrap] 🚀 Servidor rodando em http://localhost:3000
[Nest] LOG [IngestGateway] 🚀 Ingest Gateway inicializado em /ingest
[Nest] LOG [BroadcastGateway] 🚀 Broadcast Gateway inicializado em /live
[Nest] LOG [RedisService] ⏸️ Redis desativado
```

**Conexão de Cliente:**
```
[Nest] LOG [IngestGateway] 🔗 [INGEST] Nova conexão Jason. Total: 1
[Nest] LOG [BroadcastGateway] 🔗 [LIVE] Nova conexão frontend. Total: 3
```

**Processamento de Evento:**
```
[Nest] DEBUG [IngestGateway] 📨 [INGEST] Mensagem recebida: {"patient":"p8",...}
[Nest] LOG [PatientsService] 📊 Paciente p8 atualizado: Score=3, Risco=high, HR=121, SpO2=88%
[Nest] WARN [PatientsService] ⚠️ ALERTA: Paciente p8 com risco HIGH!
[Nest] LOG [IngestGateway] ✅ [INGEST] Evento processado: p8 (sample 1)
[Nest] LOG [BroadcastGateway] 📤 [LIVE] Broadcast: p8 → 3 clientes
[Nest] WARN [BroadcastGateway] 🚨 [LIVE] ALERTA broadcast: p8 (high)
```

**Erro de Validação:**
```
[Nest] ERROR [IngestGateway] ❌ [INGEST] Erro: Validação falhou: hr must not be greater than 300
[Nest] DEBUG [IngestGateway] ❌ [INGEST] Dados recebidos: {"patient":"p8","hr":500,...}
```

---

## 🧪 Testes

### Instalar wscat

```bash
npm install -g wscat
```

### Testar WebSocket Ingest

```bash
# Conectar
wscat -c ws://localhost:3000/ingest

# Enviar evento válido
> {"patient":"p8","sample":1,"profile":"unstable","hr":121,"rr":34,"temp":38.8,"spo2":88,"sbp":86,"dbp":45,"avpu":"u","score":3,"risk":"high","timestamp":"2025-12-17T12:00:00Z"}

# Resposta esperada
< {"type":"ack","status":"success","patientId":"p8","sample":1,"timestamp":"..."}
```

### Testar WebSocket Live

```bash
# Conectar (em outro terminal)
wscat -c ws://localhost:3000/live

# Ao enviar evento no /ingest, receberá automaticamente:
< {"type":"patient_update","data":{"id":"p8",...},"timestamp":"..."}

# Solicitar histórico
> {"event":"get_history","data":{"patientId":"p8","limit":5}}

# Resposta
< {"type":"history","data":[...],"timestamp":"..."}
```

### Testar REST API

```bash
# Estado atual de todos
curl http://localhost:3000/patients/latest | jq

# Pacientes de alto risco
curl http://localhost:3000/patients/high-risk | jq

# Estatísticas
curl http://localhost:3000/patients/stats | jq

# Paciente específico
curl http://localhost:3000/patients/p8 | jq

# Histórico
curl "http://localhost:3000/patients/p8/history?limit=10" | jq
```

### Script de Teste Automatizado

Crie um arquivo `test-ingest.js`:

```javascript
const WebSocket = require('ws');

const ws = new WebSocket('ws://localhost:3000/ingest');

const testEvents = [
  { patient: 'p1', sample: 1, profile: 'stable', hr: 72, rr: 16, temp: 36.8, spo2: 98, sbp: 120, dbp: 80, avpu: 'a', score: 0, risk: 'low', timestamp: new Date().toISOString() },
  { patient: 'p3', sample: 1, profile: 'unstable', hr: 95, rr: 22, temp: 37.8, spo2: 94, sbp: 105, dbp: 65, avpu: 'v', score: 2, risk: 'medium', timestamp: new Date().toISOString() },
  { patient: 'p8', sample: 1, profile: 'critical', hr: 145, rr: 38, temp: 39.5, spo2: 82, sbp: 78, dbp: 42, avpu: 'p', score: 5, risk: 'critical', timestamp: new Date().toISOString() },
];

ws.on('open', () => {
  console.log('Conectado ao /ingest');
  
  testEvents.forEach((event, i) => {
    setTimeout(() => {
      console.log(`Enviando evento ${i + 1}:`, event.patient);
      ws.send(JSON.stringify(event));
    }, i * 1000);
  });
  
  setTimeout(() => ws.close(), 5000);
});

ws.on('message', (data) => {
  console.log('Resposta:', JSON.parse(data));
});

ws.on('error', (err) => {
  console.error('Erro:', err.message);
});
```

Execute:
```bash
node test-ingest.js
```

---

## 💡 Exemplos de Uso

### Exemplo 1: Integração com Jason Agent

```java
// Jason Agent (Pseudo-código)
public void sendVitals(Patient patient) {
    JSONObject event = new JSONObject();
    event.put("patient", patient.getId());
    event.put("sample", patient.getSampleCount());
    event.put("profile", calculateProfile(patient));
    event.put("hr", patient.getHeartRate());
    event.put("rr", patient.getRespiratoryRate());
    event.put("temp", patient.getTemperature());
    event.put("spo2", patient.getOxygenSaturation());
    event.put("sbp", patient.getSystolicBP());
    event.put("dbp", patient.getDiastolicBP());
    event.put("avpu", patient.getAvpuScore());
    event.put("score", calculateNEWS(patient));
    event.put("risk", calculateRisk(patient));
    event.put("timestamp", Instant.now().toString());
    
    websocket.send(event.toString());
}
```

### Exemplo 2: Frontend React

```typescript
// hooks/usePatientMonitor.ts
import { useEffect, useState, useCallback } from 'react';

interface Patient {
  id: string;
  risk: 'low' | 'medium' | 'high' | 'critical';
  score: number;
  vitals: {
    hr: number;
    rr: number;
    temp: number;
    spo2: number;
    sbp: number;
    dbp: number;
    avpu: string;
  };
  timestamp: string;
}

export function usePatientMonitor() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [alerts, setAlerts] = useState<Patient[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const ws = new WebSocket('ws://localhost:3000/live');

    ws.onopen = () => {
      setConnected(true);
      console.log('Conectado ao monitor');
    };

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      
      switch (message.type) {
        case 'patient_update':
          if (Array.isArray(message.data)) {
            setPatients(message.data);
          } else {
            setPatients(prev => {
              const idx = prev.findIndex(p => p.id === message.data.id);
              if (idx >= 0) {
                const updated = [...prev];
                updated[idx] = message.data;
                return updated;
              }
              return [...prev, message.data];
            });
          }
          break;
          
        case 'patient_alert':
          setAlerts(prev => [...prev, message.data]);
          // Remover alerta após 10 segundos
          setTimeout(() => {
            setAlerts(prev => prev.filter(a => a.id !== message.data.id));
          }, 10000);
          break;
      }
    };

    ws.onclose = () => {
      setConnected(false);
      console.log('Desconectado');
    };

    return () => ws.close();
  }, []);

  const getHistory = useCallback((patientId: string, limit?: number) => {
    // Implementar requisição de histórico
  }, []);

  return { patients, alerts, connected, getHistory };
}
```

### Exemplo 3: Dashboard Component

```tsx
// components/PatientDashboard.tsx
import { usePatientMonitor } from '../hooks/usePatientMonitor';

export function PatientDashboard() {
  const { patients, alerts, connected } = usePatientMonitor();

  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'critical': return 'bg-red-600';
      case 'high': return 'bg-orange-500';
      case 'medium': return 'bg-yellow-500';
      default: return 'bg-green-500';
    }
  };

  return (
    <div className="p-4">
      <div className="flex items-center gap-2 mb-4">
        <div className={`w-3 h-3 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`} />
        <span>{connected ? 'Conectado' : 'Desconectado'}</span>
      </div>

      {/* Alertas */}
      {alerts.map(alert => (
        <div key={alert.id} className="bg-red-100 border-l-4 border-red-500 p-4 mb-4">
          ⚠️ ALERTA: Paciente {alert.id} - Risco {alert.risk.toUpperCase()}
        </div>
      ))}

      {/* Grid de Pacientes */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {patients.map(patient => (
          <div key={patient.id} className="border rounded-lg p-4 shadow">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-lg font-bold">Leito {patient.id}</h3>
              <span className={`px-2 py-1 rounded text-white text-sm ${getRiskColor(patient.risk)}`}>
                {patient.risk.toUpperCase()}
              </span>
            </div>
            
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>❤️ FC: {patient.vitals.hr} bpm</div>
              <div>🫁 FR: {patient.vitals.rr} rpm</div>
              <div>🌡️ Temp: {patient.vitals.temp}°C</div>
              <div>💨 SpO2: {patient.vitals.spo2}%</div>
              <div>🩸 PA: {patient.vitals.sbp}/{patient.vitals.dbp}</div>
              <div>🧠 AVPU: {patient.vitals.avpu.toUpperCase()}</div>
            </div>
            
            <div className="mt-2 text-xs text-gray-500">
              Score: {patient.score} | {new Date(patient.timestamp).toLocaleTimeString()}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
```

---

## 🔧 Troubleshooting

### Problema: Conexão WebSocket recusada

**Sintomas:**
```
Error: connect ECONNREFUSED 127.0.0.1:3000
```

**Soluções:**
1. Verifique se o servidor está rodando: `npm run start:dev`
2. Verifique a porta no `.env`
3. Verifique firewall/antivírus

---

### Problema: Erro de validação constante

**Sintomas:**
```json
{"type":"error","message":"Validação falhou: ..."}
```

**Soluções:**
1. Verifique se todos os campos obrigatórios estão presentes
2. Verifique os ranges dos valores (hr: 0-300, spo2: 0-100, etc.)
3. Verifique o formato do timestamp (ISO 8601)
4. Verifique os valores de enum (profile, risk, avpu)

---

### Problema: Redis não conecta

**Sintomas:**
```
[Nest] ERROR [RedisService] ❌ Falha ao conectar Redis: connect ECONNREFUSED
```

**Soluções:**
1. Verifique se Redis está rodando: `redis-cli ping`
2. Verifique host/porta no `.env`
3. Se não precisa de Redis, defina `REDIS_ENABLED=false`

---

### Problema: Mensagens não chegam ao frontend

**Sintomas:** Frontend conectado mas não recebe atualizações.

**Soluções:**
1. Verifique se está conectado em `/live` (não `/ingest`)
2. Verifique logs do BroadcastGateway
3. Verifique se há clientes conectados: logs mostram "Total: X"
4. Teste enviando evento pelo /ingest

---

### Problema: Alta latência

**Sintomas:** Delay entre envio e recebimento.

**Soluções:**
1. Verifique carga do servidor
2. Considere ativar Redis para distribuição
3. Verifique rede entre Jason/Backend/Frontend
4. Reduza frequência de eventos se muito alta

---

## 🗺️ Roadmap

### Versão Atual (1.0.0)
- ✅ WebSocket Ingest (Jason → Backend)
- ✅ WebSocket Broadcast (Backend → Frontend)
- ✅ REST API completa
- ✅ Validação com class-validator
- ✅ Armazenamento em memória
- ✅ Redis Pub/Sub opcional
- ✅ Logs profissionais

### Versão 1.1.0 (Planejado)
- ⬜ Autenticação JWT para WebSockets
- ⬜ Rate limiting por cliente
- ⬜ Métricas Prometheus
- ⬜ Health checks

### Versão 1.2.0 (Planejado)
- ⬜ Persistência em PostgreSQL
- ⬜ Histórico ilimitado com paginação
- ⬜ Exportação de dados (CSV/JSON)
- ⬜ Webhooks para integrações

### Versão 2.0.0 (Futuro)
- ⬜ Cluster mode com Redis
- ⬜ Kubernetes deployment
- ⬜ GraphQL subscriptions
- ⬜ Machine Learning para predição de risco

---

## 📄 Licença

MIT License - Uso livre para projetos comerciais e pessoais.

---

## 👥 Contribuição

1. Fork o projeto
2. Crie uma branch (`git checkout -b feature/nova-feature`)
3. Commit suas mudanças (`git commit -m 'Add nova feature'`)
4. Push para a branch (`git push origin feature/nova-feature`)
5. Abra um Pull Request

---

## 📞 Suporte

- Issues: Abra uma issue no repositório
- Email: suporte@exemplo.com
- Documentação: Este README

---

**Desenvolvido com ❤️ para monitoramento de pacientes em tempo real**
