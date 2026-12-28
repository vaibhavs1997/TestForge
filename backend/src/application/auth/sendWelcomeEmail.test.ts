import nodemailer from 'nodemailer';
import { expect, it, vi } from 'vitest';

it('renders a welcome email without contacting SMTP', async () => {
  const transport = nodemailer.createTransport({ jsonTransport: true });
  const send = vi.spyOn(transport, 'sendMail');
  vi.spyOn(nodemailer, 'createTransport').mockReturnValue(transport as ReturnType<typeof nodemailer.createTransport>);
  vi.stubEnv('SMTP_HOST', 'fixture.invalid');
  try {
    const { sendWelcomeEmail } = await import('./sendWelcomeEmail.js');
    await expect(sendWelcomeEmail({ to: 'qa@example.com', firstName: 'Ada', organizationName: 'A & B' })).resolves.toBe(true);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'qa@example.com', html: expect.stringContaining('A &amp; B') }));
  } finally {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  }
});
