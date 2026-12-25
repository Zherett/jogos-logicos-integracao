import type { ErrorComponentProps } from "@tanstack/react-router";
import {
  HeadContent,
  Outlet,
  Link,
  createRootRoute,
  useRouter,
} from "@tanstack/react-router";
import { PlayerAuthProvider } from "@/lib/player-auth";
import { ProgressionCelebrationModal } from "@/components/games/ProgressionCelebrationModal";

function NotFoundComponent() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          A página que você está procurando não existe ou foi movida.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

function isChunkLoadLikeError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(
    msg,
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const isChunkErr = isChunkLoadLikeError(error);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {isChunkErr ? "Nova versão disponível!" : "Não foi possível carregar esta página"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {isChunkErr
            ? "A plataforma foi atualizada recentemente. Clique em atualizar para carregar os arquivos mais novos."
            : "Ocorreu um erro inesperado. Você pode tentar recarregar ou voltar ao menu inicial."}
        </p>
        {Boolean(error) && import.meta.env.DEV && (
          <details className="mt-3 text-left">
            <summary className="cursor-pointer text-xs text-muted-foreground hover:underline">
              Detalhes técnicos do erro
            </summary>
            <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-destructive/10 p-2 font-mono text-[11px] text-destructive whitespace-pre-wrap break-all">
              {error instanceof Error ? error.stack || error.message : String(error)}
            </pre>
          </details>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              if (isChunkErr && typeof window !== "undefined") {
                window.location.reload();
                return;
              }
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {isChunkErr ? "Atualizar plataforma" : "Tentar novamente"}
          </button>
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  return (
    <PlayerAuthProvider>
      <HeadContent />
      <Outlet />
      <ProgressionCelebrationModal />
    </PlayerAuthProvider>
  );
}
