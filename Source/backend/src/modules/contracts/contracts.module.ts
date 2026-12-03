import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { ContractsController } from './contracts.controller.js';
import { ContractsService } from './contracts.service.js';
import { MeContractsController } from './me-contracts.controller.js';
import { ContractPasswordService } from './contract-password.service.js';
import { ContractDocumentsService } from './contract-documents.service.js';
import { ContractMoveInService } from './contract-move-in.service.js';
import { ContractCancelService } from './contract-cancel.service.js';
import { ContractOccupantsController, MeContractOccupantsController } from './contract-occupants.controller.js';
import { ContractOccupantsService } from './contract-occupants.service.js';
import { ContractVehiclesController, MeContractVehiclesController, VehiclesController } from './contract-vehicles.controller.js';
import { ContractVehiclesService } from './contract-vehicles.service.js';
import { ContractServicesController } from './contract-services.controller.js';
import { ContractServicesService } from './contract-services.service.js';

@Module({ imports: [AuditModule], controllers: [ContractsController, MeContractsController, ContractOccupantsController, MeContractOccupantsController, ContractVehiclesController, MeContractVehiclesController, VehiclesController, ContractServicesController], providers: [ContractsService, ContractPasswordService, ContractDocumentsService, ContractMoveInService, ContractCancelService, ContractOccupantsService, ContractVehiclesService, ContractServicesService], exports: [ContractsService, ContractOccupantsService, ContractVehiclesService] })
export class ContractsModule {}
