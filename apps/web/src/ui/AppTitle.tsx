import { APP_NAME, APP_SUBTITLE, BRAND_NAME } from '../messages/ja';

/** ヘッダーの画像（Wit Welfare のロゴ）。public/brand に置いた透過PNG（P11-09） */
export function BrandLogo({ className = 'h-7' }: { className?: string }) {
  return <img src={`${import.meta.env.BASE_URL}brand/wit-welfare.png`} alt={BRAND_NAME} width={495} height={96} className={`w-auto ${className}`} />;
}

/** アプリ名とサブタイトル（P11-05）。大きさは画面ごとに変える */
export function AppTitle({ size = 'md', logo = false }: { size?: 'md' | 'lg' | 'xl'; logo?: boolean }) {
  const title = size === 'xl' ? 'text-3xl' : size === 'lg' ? 'text-2xl' : 'text-xl';
  return (
    <div className="space-y-2">
      {logo && <BrandLogo className={size === 'md' ? 'h-7' : 'h-10'} />}
      <div>
        <h1 className={`${title} font-bold leading-tight text-brand dark:text-[#9fd1bf]`}>{APP_NAME}</h1>
        <p className="text-sm font-bold tracking-wide text-ink/75 dark:text-white/75">{APP_SUBTITLE}</p>
      </div>
    </div>
  );
}
