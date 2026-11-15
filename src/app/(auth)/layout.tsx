// Session-függő oldalak: mindig kérésidőben renderelődnek .
export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
