export type BackupFrequencia = "diario" | "semanal" | "mensal" | "desativado";

export interface Preferencias {
  id?: string;
  userId?: string;
  backupAutomatico?: boolean;
  backupFrequencia?: BackupFrequencia;
  backupQuantidadeMaxima?: number; // 1-12, quantidade de backups automáticos mantidos
  backupDiaSemana?: number;  // 0=domingo … 6=sábado (usado quando semanal)
  backupDiaMes?: number;     // 1-31 (usado quando mensal)
  ultimoBackupEm?: string | Date | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface AtualizarPreferenciasDTO {
  backupAutomatico?: boolean;
  backupFrequencia?: BackupFrequencia;
  backupQuantidadeMaxima?: number;
  backupDiaSemana?: number;
  backupDiaMes?: number;
}

export interface MessageResponse {
  message: string;
}