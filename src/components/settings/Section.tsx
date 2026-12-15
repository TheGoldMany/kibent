import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Beállítás-kártya ikonnal, címmel és rövid leírással. */
export function Section({
  icon: Icon,
  title,
  description,
  children,
  id,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <Card id={id} className={id ? "scroll-mt-28" : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="h-6 w-6" /> {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
