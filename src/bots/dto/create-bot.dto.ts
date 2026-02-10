import { IsString, IsUrl, MinLength, MaxLength } from 'class-validator';

export class CreateBotDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsUrl({ require_tld: false })
  @MaxLength(500)
  webhookUrl: string;
}

