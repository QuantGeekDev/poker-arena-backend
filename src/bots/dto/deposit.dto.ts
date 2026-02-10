import { IsInt, Min, Max } from 'class-validator';

export class DepositDto {
  @IsInt()
  @Min(1)
  @Max(10000000)
  amount: number;
}

