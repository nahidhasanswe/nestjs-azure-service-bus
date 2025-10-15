import { DynamicModule, Module, Global, Provider } from '@nestjs/common';
import { AzureServiceBusOptions } from '../interfaces/bus-options.interface';
import { AZURE_SERVICE_BUS_CLIENT, AZURE_SERVICE_BUS_OPTIONS } from '../constants/bus-service.options';
import { AzureServiceBusService } from '../services/azure-service-bus.service';

@Global()
@Module({})
export class AzureServiceBusModule {
  static forRoot(options: AzureServiceBusOptions): DynamicModule {
    const providers: Provider[] = [
      {
        provide: AZURE_SERVICE_BUS_OPTIONS,
        useValue: options,
      },
      {
        provide: AZURE_SERVICE_BUS_CLIENT,
        useFactory: (options: AzureServiceBusOptions) => {
          return new AzureServiceBusService(options);
        },
        inject: [AZURE_SERVICE_BUS_OPTIONS],
      },
      AzureServiceBusService,
    ];

    return {
      module: AzureServiceBusModule,
      providers,
      exports: [AzureServiceBusService, AZURE_SERVICE_BUS_CLIENT],
    };
  }

  static forRootAsync(options: {
    useFactory: (...args: any[]) => Promise<AzureServiceBusOptions> | AzureServiceBusOptions;
    inject?: any[];
  }): DynamicModule {
    const providers: Provider[] = [
      {
        provide: AZURE_SERVICE_BUS_OPTIONS,
        useFactory: options.useFactory,
        inject: options.inject || [],
      },
      {
        provide: AZURE_SERVICE_BUS_CLIENT,
        useFactory: (options: AzureServiceBusOptions) => {
          return new AzureServiceBusService(options);
        },
        inject: [AZURE_SERVICE_BUS_OPTIONS],
      },
      AzureServiceBusService,
    ];

    return {
      module: AzureServiceBusModule,
      providers,
      exports: [AzureServiceBusService, AZURE_SERVICE_BUS_CLIENT],
    };
  }
}