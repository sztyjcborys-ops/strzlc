import { Bell, Settings, Share, SquarePlus } from 'lucide-react'

const strong = 'font-medium text-foreground'
const icon = 'inline size-3.5 align-[-2px] text-foreground'

export function IosInstallSteps({ withPush = false }: { withPush?: boolean }) {
  return (
    <ol className="flex list-decimal flex-col gap-1 pl-4 text-xs leading-relaxed text-muted-foreground">
      <li>
        Otwórz panel w <strong className={strong}>Safari</strong> i stuknij{' '}
        <Share className={icon} aria-hidden /> <strong className={strong}>Udostępnij</strong> na dolnym pasku.
      </li>
      <li>
        Przewiń w dół i wybierz <SquarePlus className={icon} aria-hidden />{' '}
        <strong className={strong}>Do ekranu początkowego</strong>.
      </li>
      <li>
        Stuknij <strong className={strong}>Dodaj</strong> w prawym górnym rogu. Na ekranie pojawi się ikona Karczmy
        Strzelec.
      </li>
      {withPush && (
        <>
          <li>
            Uruchom panel z tej <strong className={strong}>ikony</strong>, a nie z Safari, i zaloguj się.
          </li>
          <li>
            Wejdź w <Settings className={icon} aria-hidden /> <strong className={strong}>Ustawienia</strong>, stuknij{' '}
            <Bell className={icon} aria-hidden /> <strong className={strong}>Włącz</strong> przy powiadomieniach i
            potwierdź <strong className={strong}>Zezwalaj</strong>.
          </li>
        </>
      )}
      <li className="list-none pt-1 -ml-4">Wymaga iOS 16.4 lub nowszego.</li>
    </ol>
  )
}
