import { ServiceBusClient, ServiceBusSender, ServiceBusReceiver } from '@azure/service-bus';

export interface AzureServiceBusOptions {
  connectionString: string;
  queueName?: string;
  topicName?: string;
  subscriptionName?: string;
  retryOptions?: {
    maxRetries?: number;
    delayInMs?: number;
    timeoutInMs?: number;
  };
}

export interface ServiceBusMessage<T = any> {
  pattern: string;
  data: T;
  id: string;
  timestamp: Date;
  correlationId?: string;
  replyTo?: string;
}

export interface MessageHandler<T = any, R = any> {
  pattern: string;
  handler: (data: T) => Promise<R>;
  options?: {
    isEventHandler?: boolean;
    timeout?: number;
  };
}

export interface AzureServiceBus {
  serviceBusClient: ServiceBusClient;
  sender: ServiceBusSender;
  receiver: ServiceBusReceiver;
  options: AzureServiceBusOptions;
}