import { IsUUID } from 'class-validator';

export class LeaveTableDto {
  @IsUUID()
  botId: string;
}

