import { useState } from "react";
import { newPasswordError, passwordHint, passwordMin } from "../lib/password";
import { setManagerPassword, setStaffPassword } from "./api";
import { Modal } from "./ui";

type Props = {
  staff?: { id: string; name: string };
  onClose: () => void;
  onSaved: () => void;
};

export function PasswordDialog({ staff, onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save(form: FormData) {
    if (saving) return;
    const password = String(form.get("password"));
    if (password !== form.get("repeat")) {
      setError("Пароли не совпадают.");
      return;
    }
    const issue = newPasswordError(password);
    if (issue) {
      setError(issue);
      return;
    }
    setSaving(true);
    try {
      if (staff) await setStaffPassword(staff.id, password);
      else await setManagerPassword(String(form.get("current")).trim(), password);
      onSaved();
    } catch (e) {
      setError(e instanceof Error && !(e instanceof TypeError)
        ? e.message : "Нет ответа от сервера. Проверьте соединение.");
      setSaving(false);
    }
  }
  return (
    <Modal title={staff ? "Пароль · " + staff.name : "Пароль администратора"}
      onClose={() => { if (!saving) onClose(); }}>
      <form className="access-form password-form" onInput={() => setError("")}
        onSubmit={event => {
          event.preventDefault();
          void save(new FormData(event.currentTarget));
        }}>
        {!staff && <label>Текущий пароль
          <input name="current" type="password" autoComplete="current-password"
            autoCapitalize="none" spellCheck={false} required disabled={saving} />
        </label>}
        <label>Новый пароль
          <input name="password" type="password" autoComplete="new-password" placeholder={passwordHint} minLength={passwordMin}
            autoCapitalize="none" spellCheck={false} required disabled={saving} />
        </label>
        <label>Повторите пароль
          <input name="repeat" type="password" autoComplete="new-password" minLength={passwordMin}
            autoCapitalize="none" spellCheck={false} required disabled={saving} />
        </label>
        {error && <small className="access-error" role="alert">{error}</small>}
        <small>{staff
          ? "Сотруднику нужно будет войти заново. Код входа останется прежним."
          : "После смены пароля войдите заново на всех устройствах с прежним кодом."}</small>
        <div className="password-actions">
          <button type="button" className="secondary" disabled={saving} onClick={onClose}>Отмена</button>
          <button className="primary" type="submit" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить"}</button>
        </div>
      </form>
    </Modal>
  );
}
