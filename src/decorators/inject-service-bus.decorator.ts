import { Inject } from '@nestjs/common';
import { AZURE_SERVICE_BUS_CLIENT } from 'src/constants/bus-service.options';

export const InjectServiceBus = () => Inject(AZURE_SERVICE_BUS_CLIENT);