import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { createClient, RedisClientType } from 'redis';

/**
 * Configuração do Redis
 */
interface RedisConfig {
  enabled: boolean;
  host: string;
  port: number;
  password?: string;
}

/**
 * Serviço de Redis Pub/Sub
 * Isolado e desativável - atua apenas como relay opcional
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  
  private publisherClient: RedisClientType | null = null;
  private subscriberClient: RedisClientType | null = null;
  
  private readonly config: RedisConfig = {
    enabled: process.env.REDIS_ENABLED === 'true',
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD,
  };

  private subscribers = new Map<string, Set<(message: unknown) => void>>();
  private isConnected = false;

  async onModuleInit(): Promise<void> {
    if (!this.config.enabled) {
      this.logger.log('⏸️ Redis desativado (REDIS_ENABLED !== "true")');
      return;
    }

    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.disconnect();
  }

  /**
   * Conecta aos clientes Redis
   */
  private async connect(): Promise<void> {
    try {
      const connectionUrl = this.buildConnectionUrl();

      // Cliente para publicação
      this.publisherClient = createClient({ url: connectionUrl });
      this.publisherClient.on('error', (err) => {
        this.logger.error(`❌ Redis Publisher Error: ${err.message}`);
      });

      // Cliente para subscrição
      this.subscriberClient = createClient({ url: connectionUrl });
      this.subscriberClient.on('error', (err) => {
        this.logger.error(`❌ Redis Subscriber Error: ${err.message}`);
      });

      await Promise.all([
        this.publisherClient.connect(),
        this.subscriberClient.connect(),
      ]);

      this.isConnected = true;
      this.logger.log(
        `✅ Redis conectado em ${this.config.host}:${this.config.port}`,
      );
    } catch (error) {
      this.logger.error(
        `❌ Falha ao conectar Redis: ${error instanceof Error ? error.message : 'Erro desconhecido'}`,
      );
      this.isConnected = false;
    }
  }

  /**
   * Desconecta dos clientes Redis
   */
  private async disconnect(): Promise<void> {
    try {
      if (this.publisherClient) {
        await this.publisherClient.quit();
        this.publisherClient = null;
      }
      if (this.subscriberClient) {
        await this.subscriberClient.quit();
        this.subscriberClient = null;
      }
      this.isConnected = false;
      this.logger.log('🔌 Redis desconectado');
    } catch (error) {
      this.logger.error(
        `❌ Erro ao desconectar Redis: ${error instanceof Error ? error.message : 'Erro desconhecido'}`,
      );
    }
  }

  /**
   * Constrói URL de conexão
   */
  private buildConnectionUrl(): string {
    const auth = this.config.password ? `:${this.config.password}@` : '';
    return `redis://${auth}${this.config.host}:${this.config.port}`;
  }

  /**
   * Publica mensagem em um canal
   */
  async publish(channel: string, message: unknown): Promise<void> {
    if (!this.config.enabled || !this.isConnected || !this.publisherClient) {
      return;
    }

    try {
      const messageStr = JSON.stringify(message);
      await this.publisherClient.publish(channel, messageStr);
      this.logger.debug(`📤 [REDIS] Publicado em ${channel}`);
    } catch (error) {
      this.logger.error(
        `❌ [REDIS] Erro ao publicar em ${channel}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`,
      );
    }
  }

  /**
   * Subscreve a um canal
   */
  async subscribe(
    channel: string,
    callback: (message: unknown) => void,
  ): Promise<void> {
    if (!this.config.enabled || !this.isConnected || !this.subscriberClient) {
      this.logger.warn(
        `⚠️ [REDIS] Não é possível subscrever a ${channel}: Redis não está ativo`,
      );
      return;
    }

    try {
      // Registrar callback
      if (!this.subscribers.has(channel)) {
        this.subscribers.set(channel, new Set());
      }
      this.subscribers.get(channel)!.add(callback);

      // Subscrever no Redis
      await this.subscriberClient.subscribe(channel, (message) => {
        try {
          const parsed = JSON.parse(message);
          this.subscribers.get(channel)?.forEach((cb) => cb(parsed));
        } catch {
          this.logger.error(`❌ [REDIS] Erro ao parsear mensagem de ${channel}`);
        }
      });

      this.logger.log(`📥 [REDIS] Subscrito em ${channel}`);
    } catch (error) {
      this.logger.error(
        `❌ [REDIS] Erro ao subscrever em ${channel}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`,
      );
    }
  }

  /**
   * Remove subscrição de um canal
   */
  async unsubscribe(channel: string): Promise<void> {
    if (!this.subscriberClient) return;

    try {
      await this.subscriberClient.unsubscribe(channel);
      this.subscribers.delete(channel);
      this.logger.log(`🔕 [REDIS] Dessubscrito de ${channel}`);
    } catch (error) {
      this.logger.error(
        `❌ [REDIS] Erro ao dessubscrever de ${channel}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`,
      );
    }
  }

  /**
   * Verifica se o Redis está conectado
   */
  isRedisConnected(): boolean {
    return this.isConnected;
  }

  /**
   * Verifica se o Redis está habilitado
   */
  isRedisEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Retorna status do serviço
   */
  getStatus(): {
    enabled: boolean;
    connected: boolean;
    host: string;
    port: number;
  } {
    return {
      enabled: this.config.enabled,
      connected: this.isConnected,
      host: this.config.host,
      port: this.config.port,
    };
  }
}
