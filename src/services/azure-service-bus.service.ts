import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import type { AzureServiceBus, AzureServiceBusOptions } from 'src/interfaces/bus-options.interface';
import { AzureServiceBusTransport } from 'src/transports/azure-service-bus.transport';

@Injectable()
export class AzureServiceBusService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AzureServiceBusService.name);
  private transport: AzureServiceBusTransport;

  private connectionStablish = false;

  constructor(private readonly options: AzureServiceBusOptions) {
    this.transport = new AzureServiceBusTransport(options);
  }

  async onModuleInit() {
    await this.transport.connect()
        .then(() => {
          this.connectionStablish = true;
          this.logger.log;
        })
        .catch((err) => {
          this.logger.error(err);
          this.connectionStablish = true;
        });
  }

  get isConnected() {
    return this.connectionStablish;
  }

  async onModuleDestroy() {
    await this.transport.close();
  }

  async send<TResult = any, TInput = any>(pattern: string, data: TInput): Promise<TResult> {
    return this.transport.send(pattern, data).toPromise();
  }

  async emit<TInput = any>(pattern: string, data: TInput): Promise<void> {
    return this.transport.emit(pattern, data).toPromise();
  }

  registerHandler(pattern: string, handler: (data: any) => Promise<any>) {
    this.transport.registerHandler(pattern, handler);
  }

  getClient(): AzureServiceBusTransport {
    return this.transport;
  }

  unwrap(): AzureServiceBus {
    return this.transport.unwrap<AzureServiceBus>();
  }
}