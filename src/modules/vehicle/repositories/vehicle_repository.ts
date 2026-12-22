import type {
  FuelLogDraft,
  FuelLogEntity,
  MaintenanceLogDraft,
  MaintenanceLogEntity,
  VehicleDraft,
  VehicleEntity,
} from '../models/vehicle'
import type { VehicleImportPreview, VehicleImportResult } from '../services/vehicle_import'

export interface VehicleRepository {
  initialize(): Promise<void>
  listVehicles(): Promise<VehicleEntity[]>
  createVehicle(draft: VehicleDraft): Promise<string>
  updateVehicle(id: string, draft: VehicleDraft): Promise<void>
  deleteVehicle(id: string): Promise<void>
  clearAllVehicleData(): Promise<void>
  importVehicleLogs(preview: VehicleImportPreview): Promise<VehicleImportResult>
  listFuelLogs(vehicleId: string): Promise<FuelLogEntity[]>
  listAllFuelLogs(): Promise<FuelLogEntity[]>
  createFuelLog(draft: FuelLogDraft): Promise<void>
  updateFuelLog(id: string, draft: FuelLogDraft): Promise<void>
  linkFuelLogTransaction(id: string, transactionId: string | null): Promise<void>
  deleteFuelLog(id: string): Promise<void>
  listMaintenanceLogs(vehicleId: string): Promise<MaintenanceLogEntity[]>
  listAllMaintenanceLogs(): Promise<MaintenanceLogEntity[]>
  createMaintenanceLog(draft: MaintenanceLogDraft): Promise<void>
  updateMaintenanceLog(id: string, draft: MaintenanceLogDraft): Promise<void>
  deleteMaintenanceLog(id: string): Promise<void>
}
