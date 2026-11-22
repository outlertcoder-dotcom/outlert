import { Button, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./layout";

/** Generic email rendering of an in-app notification (used when a user opts into email for a type). */
export function NotificationEmail({ title, body, url }: { title: string; body?: string | null; url?: string | null }) {
  return (
    <EmailLayout preview={title}>
      <Text style={emailStyles.h1}>{title}</Text>
      {body ? <Text style={emailStyles.p}>{body}</Text> : null}
      {url ? (
        <Button href={url} style={emailStyles.button}>
          Open
        </Button>
      ) : null}
      <Text style={emailStyles.muted}>You can change which emails you get in Settings → Notifications.</Text>
    </EmailLayout>
  );
}
