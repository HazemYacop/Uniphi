import { useSearchParams } from "react-router-dom";
import ForgotPasswordForm from "./forgot-password-form";

export default function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const recoveryLinkError = searchParams.get("error") === "recovery-link";
  return <ForgotPasswordForm recoveryLinkError={recoveryLinkError} />;
}
