import { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/ElysiumAuthContext";
import { showSuccess, showError } from "../../../utils/ElysiumToast";
import { Upload, FileSpreadsheet, CheckCircle } from "lucide-react";

const API_URL_BACKEND = "https://hab-ecosystem.onrender.com/api";

export default function ElysiumImport() {
  const { token } = useAuth();
  const [file, setFile] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (!selected) return;

    const ext = selected.name.split(".").pop().toLowerCase();
    if (ext !== "xlsx") {
      showError("Пожалуйста, выберите файл в формате .xlsx");
      setFile(null);
      return;
    }

    setFile(selected);
    setIsSuccess(false);
  };

  const handleSubmit = async () => {
    if (!file) return;

    setIsLoading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch(`${API_URL_BACKEND}/import/upload`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      if (res.ok) {
        setIsSuccess(true);
        showSuccess("Файл отправлен!");
      } else {
        const data = await res.json();
        showError(data.error || "Ошибка отправки");
      }
    } catch (err) {
      console.error(err);
      showError("Ошибка сети");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="elysium-import-body">
      <span className="text-elysium-title">Импорт фильмов</span>

      <div className="elysium-import-instruction">
        <h4>
          Для импорта ваших фильмов подготовьте файл в формате{" "}
          <strong>.xlsx</strong>
        </h4>
        <h4>В таблице должно быть:</h4>
        <ul>
          <li> — название;</li>
          <li> — год выхода;</li>
          <li> — статус: "Посмотрел" или "Буду смотреть";</li>
        </ul>
      </div>

      {isSuccess ? (
        <div className="elysium-import-success">
          <CheckCircle size={48} color="#22c55e" />
          <h2>Файл отправлен!</h2>
          <p>Изменения будут проведены в ближайшее время.</p>
          <Link to="/elysium" className="elysium-import-btn">
            Вернуться на главную
          </Link>
        </div>
      ) : (
        <div className="elysium-import-upload-area">
          <input
            type="file"
            accept=".xlsx"
            ref={fileInputRef}
            onChange={handleFileChange}
            style={{ display: "none" }}
          />

          <div
            className="elysium-import-dropzone"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileSpreadsheet size={48} color="#c70000" />
            <p>Нажмите, чтобы выбрать файл</p>
            <span>Только формат .xlsx</span>
          </div>

          {file && (
            <div className="elysium-import-file-info">
              <span>
                Выбран файл: <strong>{file.name}</strong>
              </span>
            </div>
          )}

          <button
            className="elysium-import-submit-btn"
            onClick={handleSubmit}
            disabled={!file || isLoading}
          >
            <Upload size={18} />
            {isLoading ? "Отправка..." : "Отправить файл"}
          </button>
        </div>
      )}
    </div>
  );
}
