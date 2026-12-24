import type { AxiosError } from 'axios';

/**
 * Vrai si la requête n'a reçu aucune réponse : page quittée pendant l'appel ou réseau coupé.
 * Le serveur n'a donc rien refusé, et la session ne doit pas être effacée.
 */
export function hasNoResponse(error: unknown): boolean {
  const axiosError = error as Partial<AxiosError> | undefined;
  return axiosError?.isAxiosError === true && !axiosError.response;
}
