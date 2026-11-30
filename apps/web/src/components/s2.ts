"use client";

/*
 * Composants Spectrum 2 utilisables depuis les composants serveur.
 * Le paquet @react-spectrum/s2 ne déclare pas « use client » : ce module sert de frontière client.
 * Seules des props sérialisables (texte, nombres, liens, enfants) peuvent leur être passées
 * depuis le serveur ; les gestionnaires d'événements restent dans les composants client.
 */
export {
  Badge,
  Content,
  Divider,
  Heading,
  InlineAlert,
  Link,
  LinkButton,
  ProgressCircle,
  Text,
} from "@react-spectrum/s2";
export { default as VideoIcon } from "@react-spectrum/s2/icons/Video";
