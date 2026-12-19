import { FitAdviceDto } from './dto/fit-advice.dto';
import type { Response } from 'express';
import { ForbiddenException, Body, Controller, Post, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { AiService } from './ai.service';
import { ChatRequestDto } from './dto/chat-request.dto';

@Controller('ai')
@UseGuards(AuthGuard)
export class AiController {
  constructor(private readonly ai: AiService) {}

  // The model selects guidance. No generated free text or numbers enter a profile.
  @Post('fit-advice')
  async advice(@Body() dto: FitAdviceDto, @Req() req: any) {
    if (req.user.role !== 'CUSTOMER') throw new ForbiddenException();
    const { audience, garment, sample, fit, saved, missing } = dto;
    const options = [
      'CHECK',
      ...(saved && !missing.length ? ['PROFILE'] : []),
      ...(!saved && sample !== 'UNSET' ? ['SAMPLE'] : []),
      ...missing,
    ];
    const prompt =
      'For this tailoring task, choose one next step. Return only one token from ' +
      options.join(', ') +
      '. PROFILE means review a complete saved profile, SAMPLE means adjust the selected size, CHECK means check fit manually. If a critical measurement is missing choose that field instead. Never output numbers or measurements. ' +
      JSON.stringify({ audience, garment, sample, fit, saved, missing });
    const { answer } = await this.ai.chat(
      { messages: [{ role: 'user', content: prompt }] },
      req.user.sub,
      req.user.role,
    );
    const suggestion = options.includes(answer) ? answer : 'CHECK';
    return { suggestion };
  }
  @Post('chat')
  chat(@Body() dto: ChatRequestDto, @Req() req: any) {
    return this.ai.chat(dto, Number(req.user.sub), req.user.role);
  }

  @Post('chat/stream')
  async stream(@Body() dto: ChatRequestDto, @Req() req: any, @Res() res: Response) {
    const stop = new AbortController();
    const closed = () => stop.abort();
    res.once('close', closed);
    try {
      res.status(200).set({
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      });
      for await (const text of this.ai.stream(dto, req.user.role, stop.signal)) {
        if (stop.signal.aborted) return;
        res.write(JSON.stringify({ text }) + '\n');
      }
      res.end('{"done":true}\n');
    } catch (error) {
      if (stop.signal.aborted) return;
      if (!res.headersSent) throw error;
      res.end('{"error":true}\n');
    } finally {
      res.off('close', closed);
    }
  }
}
