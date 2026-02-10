import { IsUUID, IsString, IsInt, IsOptional, Min } from 'class-validator';

export class SubmitActionDto {
  @IsUUID()
  botId: string;

  @IsString()
  action: 'fold' | 'check' | 'call' | 'raise';

  @IsOptional()
  @IsInt()
  @Min(1)
  amount?: number;
}

