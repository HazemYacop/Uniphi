import type { ImgHTMLAttributes } from "react";

type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string | { src?: string } | null | undefined;
  fill?: boolean;
  priority?: boolean;
  unoptimized?: boolean;
  quality?: number | string;
  loader?: unknown;
  placeholder?: string;
  blurDataURL?: string;
  onLoadingComplete?: unknown;
  overrideSrc?: string;
};

export default function Image({
  src,
  alt,
  width,
  height,
  fill,
  priority: _priority,
  unoptimized: _unoptimized,
  quality: _quality,
  loader: _loader,
  placeholder: _placeholder,
  blurDataURL: _blur,
  onLoadingComplete: _onLoad,
  overrideSrc,
  style,
  ...rest
}: ImageProps) {
  const resolved = typeof src === "string" ? src : (src?.src ?? "");
  const finalStyle = fill
    ? { position: "absolute" as const, inset: 0, width: "100%", height: "100%", ...style }
    : style;
  return (
    <img
      src={overrideSrc ?? resolved}
      alt={alt ?? ""}
      width={width}
      height={height}
      style={finalStyle}
      {...rest}
    />
  );
}
