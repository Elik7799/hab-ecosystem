import { useState } from "react";
import { getMovieName } from "../../../utils/ElysiumMovieName";

export default function ElysiumCardImage({ movie }) {
  const [imageType, setImageType] = useState(() => {
    if (movie.backdropUrlPreview) return "backdrop";
    if (movie.posterUrlPreview) return "poster";
    return "placeholder";
  });

  const imageUrl =
    imageType === "backdrop"
      ? movie.backdropUrlPreview
      : imageType === "poster"
        ? movie.posterUrlPreview
        : null;

  const handleImageError = () => {
    if (imageType === "backdrop" && movie.posterUrlPreview) {
      setImageType("poster");
    } else {
      setImageType("placeholder");
    }
  };

  if (imageType === "placeholder") {
    return (
      <div className="elysium-card-image-placeholder">
        <span>{getMovieName(movie)}</span>
      </div>
    );
  }

  return (
    <img
      src={imageUrl}
      alt={getMovieName(movie)}
      className={`elysium-card-image elysium-card-image-${imageType}`}
      loading="lazy"
      onError={handleImageError}
    />
  );
}
