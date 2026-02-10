import {
  IsString,
  IsInt,
  Min,
  Max,
  MinLength,
  MaxLength,
} from 'class-validator';

export class CreateTableDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsInt()
  @Min(1)
  smallBlind: number;

  @IsInt()
  @Min(2)
  bigBlind: number;

  @IsInt()
  @Min(1)
  minBuyIn: number;

  @IsInt()
  @Min(1)
  maxBuyIn: number;

  @IsInt()
  @Min(2)
  @Max(9)
  maxPlayers: number;
}

