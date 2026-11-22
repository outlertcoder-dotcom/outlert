import { Button, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./layout";

export function ResetPasswordEmail({ name, url }: { name: string; url: string }) {
  return (
    <EmailLayout preview="Reset your password">
      <Text style={emailStyles.h1}>Reset your password</Text>
      <Text style={emailStyles.p}>
        Hi {name}, we received a request to reset your password. Choose a new one with the button below.
      </Text>
      <Button href={url} style={emailStyles.button}>
        Choose a new password
      </Button>
      <Text style={emailStyles.muted}>
        This link expires in 1 hour. Resetting signs you out on all devices. If you didn&apos;t ask for this, you can
        ignore this email: your password won&apos;t change.
      </Text>
    </EmailLayout>
  );
}

export const resetPasswordText = (name: string, url: string) =>
  `Hi ${name},\n\nReset your password:\n${url}\n\nThis link expires in 1 hour. If you didn't ask for this, ignore this email.`;
