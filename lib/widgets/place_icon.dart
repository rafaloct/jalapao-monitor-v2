/// Ícone do local: o desenho próprio do atrativo (pacote de mídia,
/// assets/atrativos/{id}.svg) quando existe; senão o ícone do tipo.
library;

import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

import '../models/place.dart';
import '../theme/place_icons.g.dart';
import '../theme/place_type_style.dart';

bool hasPlaceIcon(String placeId) => placeIconIds.contains(placeId);

class PlaceIcon extends StatelessWidget {
  final Place place;

  /// Lado do quadrado ocupado (o SVG já traz fundo arredondado).
  final double size;

  const PlaceIcon({super.key, required this.place, this.size = 40});

  @override
  Widget build(BuildContext context) {
    if (hasPlaceIcon(place.id)) {
      return SvgPicture.asset(
        'assets/atrativos/${place.id}.svg',
        width: size,
        height: size,
        semanticsLabel: place.name,
      );
    }
    final color = PlaceTypeStyle.color(place.type);
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(size * 0.28),
      ),
      child: Icon(
        PlaceTypeStyle.icon(place.type),
        color: color,
        size: size * 0.6,
      ),
    );
  }
}
