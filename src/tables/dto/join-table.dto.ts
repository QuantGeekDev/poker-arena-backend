import { IsUUID, IsInt, IsOptional, Min, Max } from 'class-validator';

export class JoinTableDto {
  @IsUUID()
  botId: string;

  @IsInt()
  @Min(1)
  buyIn: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(8)
  preferredSeat?: number;
}

