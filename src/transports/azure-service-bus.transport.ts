import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ClientProxy, ReadPacket, WritePacket } from '@nestjs/microservices';
import { ServiceBusClient, ServiceBusSender, ServiceBusReceiver } from '@azure/service-bus';
import type { AzureServiceBusOptions, ServiceBusMessage } from 'src/interfaces/bus-options.interface';

@Injectable()
export class AzureServiceBusTransport extends ClientProxy implements OnModuleInit, OnModuleDestroy {

  private readonly logger = new Logger(AzureServiceBusTransport.name);
  private sbClient!: ServiceBusClient;
  private sender!: ServiceBusSender;
  private receiver!: ServiceBusReceiver;
  private readonly options: AzureServiceBusOptions;
  private readonly handlers: Map<string, (data: any) => Promise<any>> = new Map();
  private readonly pendingRequests: Map<string, (packet: WritePacket) => void> = new Map();

  constructor(options: AzureServiceBusOptions) {
    super();
    this.options = options;
  }

  async onModuleInit() {
    await this.connect();
  }

  async connect(): Promise<any> {
    try {
      this.sbClient = new ServiceBusClient(this.options.connectionString);

      const queueName = this.options.queueName || 'nestjs-service-bus';
      this.sender = this.sbClient.createSender(queueName);
      this.receiver = this.sbClient.createReceiver(queueName);

      this.startMessageListener();
      this.logger.log(`Connected to Azure Service Bus queue: ${queueName}`);
    } catch (error) {
      this.logger.error('Failed to connect to Azure Service Bus', error);
      throw error;
    }
  }

  async close() {
    await this.sbClient?.close();
    this.logger.log('Azure Service Bus connection closed');
  }

  async onModuleDestroy() {
    await this.close();
  }

  protected async dispatchEvent(packet: ReadPacket): Promise<any> {
    const message: ServiceBusMessage = {
      pattern: packet.pattern,
      data: packet.data,
      id: this.generateMessageId(),
      timestamp: new Date(),
    };

    const serviceBusMessage = {
      body: message,
      contentType: 'application/json',
      subject: packet.pattern,
      messageId: message.id,
    };

    await this.sender.sendMessages(serviceBusMessage);
    this.logger.debug(`Event dispatched: ${packet.pattern}`);
  }

  protected publish(packet: ReadPacket, callback: (packet: WritePacket) => void): () => void {
    const messageId = this.generateMessageId();

    const message: ServiceBusMessage = {
      pattern: packet.pattern,
      data: packet.data,
      id: messageId,
      timestamp: new Date(),
      replyTo: this.options.queueName,
      correlationId: messageId,
    };

    this.pendingRequests.set(messageId, callback);

    const serviceBusMessage = {
      body: message,
      contentType: 'application/json',
      subject: packet.pattern,
      messageId: message.id,
      correlationId: message.correlationId,
      replyTo: message.replyTo,
    };

    this.sender.sendMessages(serviceBusMessage)
      .then(() => {
        this.logger.debug(`Message published: ${packet.pattern}`);
      })
      .catch(error => {
        callback({ err: error });
        this.pendingRequests.delete(messageId);
      });

    // Return cleanup function
    return () => {
      this.pendingRequests.delete(messageId);
    };
  }

  private startMessageListener() {
    this.receiver.subscribe({
      processMessage: async (brokeredMessage) => {
        try {
          await this.handleIncomingMessage(brokeredMessage);
          await this.receiver.completeMessage(brokeredMessage);
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          this.logger.error(`Error processing message: ${errorMessage}`);
          await this.receiver.abandonMessage(brokeredMessage);
        }
      },
      processError: async (args) => {
        const errorMessage = args.error instanceof Error ? args.error.message : String(args.error);
        this.logger.error(`Error in message processor: ${errorMessage}`);
      },
    });
  }

  private async handleIncomingMessage(brokeredMessage: any) {
    const message: ServiceBusMessage = brokeredMessage.body;

    if (message.pattern === 'RESPONSE') {
      await this.handleResponseMessage(message);
    } else if (this.handlers.has(message.pattern)) {
      await this.handleRequestMessage(message, brokeredMessage);
    } else {
      this.logger.warn(`No handler found for pattern: ${message.pattern}`);
    }
  }

  public unwrap<T>(): T {
    return {
      serviceBusClient: this.sbClient,
      sender: this.sender,
      receiver: this.receiver,
      options: this.options,
    } as T;
  }

  private async handleResponseMessage(message: ServiceBusMessage) {
    const callback = this.pendingRequests.get(message.correlationId || '');
    if (callback) {
      if (message.data?.error) {
        callback({ err: message.data.error });
      } else {
        callback({ response: message.data, isDisposed: true });
      }
      this.pendingRequests.delete(message.correlationId || '');
    }
  }

  private async handleRequestMessage(message: ServiceBusMessage, brokeredMessage: any) {
    const handler = this.handlers.get(message.pattern);

    if (!handler) {
      this.logger.warn(`No handler found for pattern: ${message.pattern}`);
      return;
    }

    try {
      const result = await handler(message.data);

      if (message.replyTo) {
        const responseMessage: ServiceBusMessage = {
          pattern: 'RESPONSE',
          data: result,
          id: this.generateMessageId(),
          timestamp: new Date(),
          correlationId: message.id,
        };

        const responseBrokeredMessage = {
          body: responseMessage,
          contentType: 'application/json',
          subject: 'RESPONSE',
          messageId: responseMessage.id,
          correlationId: message.id,
          to: message.replyTo,
        };

        const responseSender = this.sbClient.createSender(message.replyTo);
        await responseSender.sendMessages(responseBrokeredMessage);
        await responseSender.close();
      }
    } catch (error) {
      this.logger.error(`Error executing handler for ${message.pattern}:`, error);

      const errorMessage = error instanceof Error ? error.message : String(error);

      if (message.replyTo) {
        const errorResponse: ServiceBusMessage = {
          pattern: 'RESPONSE',
          data: { error: errorMessage },
          id: this.generateMessageId(),
          timestamp: new Date(),
          correlationId: message.id,
        };

        const errorBrokeredMessage = {
          body: errorResponse,
          contentType: 'application/json',
          subject: 'RESPONSE',
          messageId: errorResponse.id,
          correlationId: message.id,
          to: message.replyTo,
        };

        const responseSender = this.sbClient.createSender(message.replyTo);
        await responseSender.sendMessages(errorBrokeredMessage);
        await responseSender.close();
      }
    }
  }

  public registerHandler(pattern: string, handler: (data: any) => Promise<any>) {
    this.handlers.set(pattern, handler);
    this.logger.log(`Handler registered for pattern: ${pattern}`);
  }

  private generateMessageId(): string {
    return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}