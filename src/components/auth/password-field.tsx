"use client";

import { useState } from "react";

export function PasswordField() {
  const [visible, setVisible] = useState(false);
  return <div className="auth-password-field">
    <input className="field" id="password" name="password" type={visible ? "text" : "password"}
      autoComplete="current-password" required maxLength={1024} />
    <button className="auth-password-toggle" type="button" aria-pressed={visible}
      aria-label={visible ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVisible(value => !value)}>
      {visible ? "Ocultar" : "Mostrar"}
    </button>
  </div>;
}
