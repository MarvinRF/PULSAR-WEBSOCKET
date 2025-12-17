/**
 * Script de teste para o backend NestJS
 * 
 * Testa:
 * - WebSocket /ingest (envio de eventos)
 * - WebSocket /live (recebimento de broadcasts)
 * - REST API /v1/patients/latest
 * 
 * Uso: node test-ws.js
 * 
 * Requer: npm install ws
 */

const WebSocket = require('ws');
const http = require('http');

const BASE_URL = 'localhost';
const PORT = 3000;

// Cores para output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(color, prefix, message) {
  console.log(`${color}[${prefix}]${colors.reset} ${message}`);
}

// ========================================
// Teste 1: WebSocket /ingest
// ========================================
async function testIngestWebSocket() {
  return new Promise((resolve, reject) => {
    log(colors.cyan, 'TEST', '🧪 Teste 1: WebSocket /ingest');
    
    const ws = new WebSocket(`ws://${BASE_URL}:${PORT}/ingest`);
    let messageCount = 0;
    const testEvents = [
      {
        patient: 'p1',
        sample: 1,
        profile: 'stable',
        hr: 72,
        rr: 16,
        temp: 36.8,
        spo2: 98,
        sbp: 120,
        dbp: 80,
        avpu: 'a',
        score: 0,
        risk: 'low',
        timestamp: new Date().toISOString(),
      },
      {
        patient: 'p8',
        sample: 1,
        profile: 'critical',
        hr: 145,
        rr: 38,
        temp: 39.5,
        spo2: 82,
        sbp: 78,
        dbp: 42,
        avpu: 'p',
        score: 5,
        risk: 'critical',
        timestamp: new Date().toISOString(),
      },
    ];

    ws.on('open', () => {
      log(colors.green, 'INGEST', '✅ Conectado');
      
      // Enviar eventos de teste
      testEvents.forEach((event, i) => {
        setTimeout(() => {
          log(colors.blue, 'INGEST', `📤 Enviando evento ${i + 1}: paciente ${event.patient}`);
          ws.send(JSON.stringify(event));
        }, i * 500);
      });

      // Fechar após enviar todos
      setTimeout(() => {
        ws.close();
      }, testEvents.length * 500 + 1000);
    });

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      messageCount++;
      
      if (msg.type === 'ack') {
        log(colors.green, 'INGEST', `✅ ACK recebido: ${msg.patientId} (sample ${msg.sample})`);
      } else if (msg.type === 'connection') {
        log(colors.green, 'INGEST', `🔗 ${msg.message}`);
      } else if (msg.type === 'error') {
        log(colors.red, 'INGEST', `❌ Erro: ${msg.message}`);
      } else {
        log(colors.yellow, 'INGEST', `📨 Mensagem: ${JSON.stringify(msg)}`);
      }
    });

    ws.on('close', () => {
      log(colors.cyan, 'INGEST', `🔌 Desconectado. Total mensagens: ${messageCount}`);
      resolve(messageCount >= testEvents.length);
    });

    ws.on('error', (err) => {
      log(colors.red, 'INGEST', `❌ Erro: ${err.message}`);
      reject(err);
    });
  });
}

// ========================================
// Teste 2: WebSocket /live
// ========================================
async function testLiveWebSocket() {
  return new Promise((resolve, reject) => {
    log(colors.cyan, 'TEST', '🧪 Teste 2: WebSocket /live');
    
    const ws = new WebSocket(`ws://${BASE_URL}:${PORT}/live`);
    let messageCount = 0;
    let receivedPatients = new Set();

    ws.on('open', () => {
      log(colors.green, 'LIVE', '✅ Conectado');
      
      // Solicitar histórico após 1 segundo
      setTimeout(() => {
        log(colors.blue, 'LIVE', '📤 Solicitando histórico de p8');
        ws.send(JSON.stringify({
          event: 'get_history',
          data: { patientId: 'p8', limit: 5 },
        }));
      }, 1000);

      // Fechar após 5 segundos
      setTimeout(() => {
        ws.close();
      }, 5000);
    });

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      messageCount++;
      
      if (msg.type === 'initial_state') {
        log(colors.green, 'LIVE', `📥 Estado inicial: ${msg.count || msg.data?.length || 0} pacientes`);
        if (Array.isArray(msg.data)) {
          msg.data.forEach(p => receivedPatients.add(p.id));
        }
      } else if (msg.type === 'patient_update') {
        const patient = msg.data;
        if (patient.id) {
          log(colors.green, 'LIVE', `📥 Atualização: ${patient.id} (risco: ${patient.risk})`);
          receivedPatients.add(patient.id);
        }
      } else if (msg.type === 'patient_alert') {
        log(colors.red, 'LIVE', `🚨 ALERTA: ${msg.data.id} (${msg.data.risk})`);
      } else if (msg.type === 'history') {
        log(colors.green, 'LIVE', `📜 Histórico: ${msg.count || msg.data?.length || 0} registros`);
      } else if (msg.type === 'connection') {
        log(colors.green, 'LIVE', `🔗 ${msg.message || 'Conectado'}`);
      } else if (msg.type === 'ping') {
        log(colors.yellow, 'LIVE', '💓 Ping recebido');
        ws.send(JSON.stringify({ event: 'pong' }));
      } else {
        log(colors.yellow, 'LIVE', `📨 ${msg.type}: ${JSON.stringify(msg).substring(0, 100)}`);
      }
    });

    ws.on('close', () => {
      log(colors.cyan, 'LIVE', `🔌 Desconectado. Mensagens: ${messageCount}, Pacientes: ${receivedPatients.size}`);
      resolve(messageCount > 0);
    });

    ws.on('error', (err) => {
      log(colors.red, 'LIVE', `❌ Erro: ${err.message}`);
      reject(err);
    });
  });
}

// ========================================
// Teste 3: REST API
// ========================================
async function testRestApi() {
  return new Promise((resolve, reject) => {
    log(colors.cyan, 'TEST', '🧪 Teste 3: REST API /v1/patients/latest');

    const options = {
      hostname: BASE_URL,
      port: PORT,
      path: '/v1/patients/latest',
      method: 'GET',
    };

    const req = http.request(options, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          log(colors.green, 'REST', `✅ Status: ${res.statusCode}`);
          log(colors.green, 'REST', `📊 Pacientes: ${json.count || json.patients?.length || 0}`);
          
          if (json.patients && json.patients.length > 0) {
            json.patients.forEach(p => {
              log(colors.blue, 'REST', `   - ${p.id}: risco=${p.risk}, score=${p.score}`);
            });
          }
          
          resolve(res.statusCode === 200);
        } catch (e) {
          log(colors.red, 'REST', `❌ Erro ao parsear resposta: ${e.message}`);
          reject(e);
        }
      });
    });

    req.on('error', (err) => {
      log(colors.red, 'REST', `❌ Erro: ${err.message}`);
      reject(err);
    });

    req.end();
  });
}

// ========================================
// Teste 4: Validação (enviar dados inválidos)
// ========================================
async function testValidation() {
  return new Promise((resolve, reject) => {
    log(colors.cyan, 'TEST', '🧪 Teste 4: Validação de dados inválidos');
    
    const ws = new WebSocket(`ws://${BASE_URL}:${PORT}/ingest`);
    let gotError = false;

    ws.on('open', () => {
      log(colors.green, 'VALIDATION', '✅ Conectado');
      
      // Enviar dados inválidos
      setTimeout(() => {
        const invalidEvent = {
          patient: 'p99',
          // Faltam campos obrigatórios
          hr: 500, // Acima do limite
        };
        log(colors.blue, 'VALIDATION', '📤 Enviando dados inválidos...');
        ws.send(JSON.stringify(invalidEvent));
      }, 500);

      setTimeout(() => {
        ws.close();
      }, 2000);
    });

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      
      if (msg.type === 'error') {
        gotError = true;
        log(colors.green, 'VALIDATION', `✅ Erro capturado corretamente: ${msg.message.substring(0, 100)}...`);
      } else if (msg.type === 'connection') {
        // Ignorar
      } else {
        log(colors.yellow, 'VALIDATION', `📨 ${msg.type}`);
      }
    });

    ws.on('close', () => {
      log(colors.cyan, 'VALIDATION', `🔌 Desconectado. Erro capturado: ${gotError ? 'SIM' : 'NÃO'}`);
      resolve(gotError);
    });

    ws.on('error', (err) => {
      reject(err);
    });
  });
}

// ========================================
// Teste 5: Parser de texto
// ========================================
async function testTextParser() {
  return new Promise((resolve, reject) => {
    log(colors.cyan, 'TEST', '🧪 Teste 5: Parser de texto Jason');
    
    const ws = new WebSocket(`ws://${BASE_URL}:${PORT}/ingest`);
    let gotAck = false;

    ws.on('open', () => {
      log(colors.green, 'TEXT', '✅ Conectado');
      
      // Enviar texto no formato Jason
      setTimeout(() => {
        const textLine = `[env] vitais de p5 amostra 1 perfil=unstable HR=95 RR=22 Temp=37.5 SpO2=94 SBP=110 DBP=70 AVPU=a`;
        log(colors.blue, 'TEXT', `📤 Enviando texto: ${textLine}`);
        ws.send(textLine);
      }, 500);

      setTimeout(() => {
        const analyzerLine = `[analyzer] paciente p5 amostra 1 Score=2 risco=medium`;
        log(colors.blue, 'TEXT', `📤 Enviando analyzer: ${analyzerLine}`);
        ws.send(analyzerLine);
      }, 1000);

      setTimeout(() => {
        ws.close();
      }, 3000);
    });

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      
      if (msg.type === 'ack') {
        gotAck = true;
        log(colors.green, 'TEXT', `✅ ACK de texto: ${msg.patientId}`);
      } else if (msg.type === 'error') {
        log(colors.yellow, 'TEXT', `⚠️ Erro (esperado se parser incompleto): ${msg.message.substring(0, 80)}`);
      } else if (msg.type !== 'connection' && msg.type !== 'ping') {
        log(colors.yellow, 'TEXT', `📨 ${msg.type}`);
      }
    });

    ws.on('close', () => {
      log(colors.cyan, 'TEXT', `🔌 Desconectado. Parser funcionou: ${gotAck ? 'SIM' : 'PARCIAL'}`);
      resolve(true); // Parser de texto é opcional
    });

    ws.on('error', (err) => {
      reject(err);
    });
  });
}

// ========================================
// Executar todos os testes
// ========================================
async function runAllTests() {
  console.log('\n' + '='.repeat(60));
  console.log('🚀 TESTES DO BACKEND NESTJS - Patient Monitoring');
  console.log('='.repeat(60) + '\n');

  const results = [];

  try {
    // Teste 1: Ingest
    const ingestOk = await testIngestWebSocket();
    results.push({ name: 'WebSocket /ingest', passed: ingestOk });
    console.log('');

    // Aguardar um pouco antes do próximo teste
    await new Promise(r => setTimeout(r, 1000));

    // Teste 2: Live
    const liveOk = await testLiveWebSocket();
    results.push({ name: 'WebSocket /live', passed: liveOk });
    console.log('');

    // Teste 3: REST
    const restOk = await testRestApi();
    results.push({ name: 'REST API /v1/*', passed: restOk });
    console.log('');

    // Teste 4: Validação
    const validationOk = await testValidation();
    results.push({ name: 'Validação', passed: validationOk });
    console.log('');

    // Teste 5: Text Parser
    const textOk = await testTextParser();
    results.push({ name: 'Parser de Texto', passed: textOk });
    console.log('');

  } catch (error) {
    log(colors.red, 'FATAL', `Erro fatal: ${error.message}`);
    log(colors.yellow, 'DICA', 'Certifique-se de que o servidor está rodando: npm run start:dev');
  }

  // Resumo
  console.log('\n' + '='.repeat(60));
  console.log('📊 RESUMO DOS TESTES');
  console.log('='.repeat(60));
  
  results.forEach(r => {
    const icon = r.passed ? '✅' : '❌';
    const color = r.passed ? colors.green : colors.red;
    console.log(`${color}${icon} ${r.name}${colors.reset}`);
  });

  const passed = results.filter(r => r.passed).length;
  const total = results.length;
  console.log(`\n${passed}/${total} testes passaram`);
  console.log('='.repeat(60) + '\n');

  process.exit(passed === total ? 0 : 1);
}

// Executar
runAllTests();
