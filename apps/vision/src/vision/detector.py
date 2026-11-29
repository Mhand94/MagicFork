"""Détection des personnes avec RF-DETR (Roboflow, licence Apache 2.0).

Seules les tailles nano, small, medium et large sont autorisées (les tailles XL/2XL sont sous licence PML).
API vérifiée sur rfdetr 1.12.1 : `optimize_for_inference` n'existe pas dans cette version.
"""

from __future__ import annotations

import logging
import warnings
from collections.abc import Iterator
from contextlib import contextmanager

import cv2
import numpy as np
import supervision as sv
import torch

log = logging.getLogger("vision.detector")


def select_device(choice: str) -> str:
    """Choisit le meilleur périphérique disponible : CUDA (NVIDIA) > MPS (Apple Silicon) > CPU."""
    cuda = torch.cuda.is_available()
    mps = torch.backends.mps.is_available()
    if choice == "auto":
        return "cuda" if cuda else "mps" if mps else "cpu"
    if (choice == "cuda" and not cuda) or (choice == "mps" and not mps):
        log.warning("Périphérique « %s » indisponible : utilisation du CPU", choice)
        return "cpu"
    return choice


def _model_class(size: str) -> type:
    # Import différé : le chargement de rfdetr est long et n'est utile qu'ici.
    from rfdetr import RFDETRLarge, RFDETRMedium, RFDETRNano, RFDETRSmall

    return {"nano": RFDETRNano, "small": RFDETRSmall, "medium": RFDETRMedium, "large": RFDETRLarge}[size]


@contextmanager
def _quiet_library_warnings() -> Iterator[None]:
    """Masque les avertissements internes de PyTorch / transformers pendant le chargement du modèle."""
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", category=torch.jit.TracerWarning)
        for module in (r"torch\..*", r"transformers\..*", r"rfdetr\..*"):
            warnings.filterwarnings("ignore", category=FutureWarning, module=module)
            warnings.filterwarnings("ignore", category=UserWarning, module=module)
        yield


def find_person_class_id(model: object) -> int:
    """Identifiant de la classe « person », lu dans le paquet installé (jamais codé en dur)."""
    from rfdetr.utilities.class_names import prediction_labels

    mapping = prediction_labels(model).class_id_to_name  # type: ignore[arg-type]
    for class_id, name in mapping.items():
        if name == "person":
            return int(class_id)
    raise RuntimeError("La classe « person » est absente du modèle chargé.")


class PersonDetector:
    def __init__(self, size: str, confidence: float, device: str, *, optimize: bool = True) -> None:
        log.info("Chargement du modèle RF-DETR %s sur %s…", size.capitalize(), device.upper())
        with _quiet_library_warnings():
            model = _model_class(size)(device=device)
        self.person_class_id = find_person_class_id(model)
        self.confidence = confidence
        # rfdetr 1.12 : l'optimisation passe par model.inference(), qui renvoie un prédicteur compilé
        # (TorchScript sur CPU, CUDA Graph sur NVIDIA). `optimize_for_inference` n'existe plus.
        # PyTorch 2.15 annonce que le traçage TorchScript « peut casser » sous Python 3.14+ :
        # en cas d'échec, on revient au modèle standard (≈ 30 % plus lent, mêmes résultats).
        self._predictor = model
        if optimize:
            try:
                with _quiet_library_warnings():
                    self._predictor = model.inference(compile=True, batch_size=1)
                log.info("Modèle optimisé pour l'inférence (prédicteur compilé)")
            except Exception as error:  # la compilation dépend de la version de PyTorch et du matériel
                log.warning("Optimisation impossible (%s) : utilisation du modèle standard", error)
        log.info("Modèle prêt (classe « person » = %d)", self.person_class_id)

    def detect(self, frame_bgr: np.ndarray) -> sv.Detections:
        # OpenCV fournit des images BGR ; RF-DETR attend du RGB.
        frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        detections = self._predictor.predict(frame_rgb, threshold=self.confidence, include_source_image=False)
        if not isinstance(detections, sv.Detections):  # predict() renvoie une liste pour un lot d'images
            detections = detections[0]
        return detections[detections.class_id == self.person_class_id]
