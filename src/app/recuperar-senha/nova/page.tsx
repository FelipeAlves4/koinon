import { updatePassword } from "@/app/login/actions";
import "../../login/auth.css";
export default async function NewPassword({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {status}=await searchParams;
 return <main className="auth-main" style={{minHeight:"100svh"}}><section className="auth-card"><h1>Definir nova senha</h1>{status&&<p role="alert">Não foi possível salvar. Confira a senha e tente novamente.</p>}<form action={updatePassword} className="form-field"><label htmlFor="password">Nova senha</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={1024} required className="field"/><p>Use pelo menos 10 caracteres.</p><button className="button button-primary button-md">Salvar nova senha</button></form></section></main>;
}
