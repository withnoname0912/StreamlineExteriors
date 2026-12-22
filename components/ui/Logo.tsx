import Image from "next/image"

/** White logo on dark, original blue logo on light. The theme styles show one of them. */
export default function Logo({ className, eager }: { className: string; eager?: boolean }) {
  const shared = {
    width: 640,
    height: 118,
    sizes: "240px",
    alt: "Streamline Exteriors",
    loading: eager ? ("eager" as const) : ("lazy" as const),
  }
  return (
    <>
      <Image {...shared} alt={shared.alt} src="/images/logo-white.png" className={`${className} w-auto dark-only`} />
      <Image {...shared} alt={shared.alt} src="/images/logo-blue.png" className={`${className} w-auto light-only`} />
    </>
  )
}
