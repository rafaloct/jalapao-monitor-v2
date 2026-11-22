import 'package:google_fonts/google_fonts.dart';
import 'package:material_ui/material_ui.dart';

/// Tema único do app (issue #60 + redesign UI-2).
///
/// Todos os tokens de cor nomeados vivem aqui; screens não usam hex inline.
/// Os tokens `*Deep`, `text*`, `ok/warn/danger/info` formam a variante
/// `fieldHighContrast`: pensados para sol direto, mantêm contraste ≥ 4.5:1
/// (WCAG AA texto) sobre [background] e [surface] — verificado em
/// `test/theme/jalapao_theme_contrast_test.dart`.
class JalapaoTheme {
  JalapaoTheme._();

  // ── Família tipográfica local (bundled em assets/fonts/) ──
  static const String fontFamily = 'Outfit';

  // ── Superfícies ──────────────────────────────────────
  static const Color background = Color(0xFFFBE9E7); // Terra Suave
  static const Color surface = Color(0xFFFFFFFF); // cartões sobre terra
  static const Color surfaceMuted = Color(0xFFF3E0DC); // faixas/badges neutros
  static const Color outline = Color(0xFF8D6E63); // bordas (≥3:1 sobre terra)

  // ── Marca (preenchimentos) ───────────────────────────
  static const Color primary = Color(0xFFD87D4A); // Laranja Cerrado
  static const Color secondary = Color(0xFF00ACC1); // Azul Fervedouro
  static const Color accent = Color(0xFFFBC02D); // Capim Dourado

  // ── Marca em alto contraste (texto/ícone/CTA) ────────
  static const Color primaryDeep = Color(0xFF9C4A1E);
  static const Color secondaryDeep = Color(0xFF006064);
  static const Color accentDeep = Color(0xFF7A5A00);
  static const Color onPrimary = Color(0xFFFFFFFF);

  // ── Texto ────────────────────────────────────────────
  static const Color textPrimary = Color(0xFF3E2723); // Marrom Café
  static const Color textMuted = Color(0xFF5D4037);
  static const Color textFaint = Color(0xFF795548);

  /// Alias histórico de [textPrimary]; preservado para não quebrar imports.
  static const Color textSync = textPrimary;

  // ── Estados (semáforo de campo) ──────────────────────
  static const Color ok = Color(0xFF1B5E20);
  static const Color warn = Color(0xFF8D4E00);
  static const Color danger = Color(0xFFB71C1C);
  static const Color info = Color(0xFF0D47A1);

  /// Alias histórico de [danger].
  static const Color error = danger;

  // ── Cartões do fervedouro ────────────────────────────
  static const Color cardQueue = Color(0xFFFFCCBC); // Adobe
  static const Color cardWater = Color(0xFFB2EBF2); // Turquesa Claro

  /// Alvo mínimo de toque em campo (Material: 48dp).
  static const double minTouch = 48;

  /// Números com largura fixa (evita tremor em timers e contadores ao vivo).
  static const List<FontFeature> tabularFigures = [
    FontFeature.tabularFigures(),
  ];

  /// Cor de estado por razão ocupação/capacidade (Putjorn SAFER / Neubig).
  static Color occupancyColor(int occupancy, int capacity) {
    if (capacity <= 0) return info;
    final ratio = occupancy / capacity;
    if (ratio >= 1.0) return danger;
    if (ratio >= 0.8) return warn;
    return ok;
  }

  /// Rótulo curto de estado operacional por regra visível (Neubig 2024).
  static String occupancyStatusLabel(int occupancy, int capacity) {
    if (capacity <= 0) return 'LIVRE';
    final ratio = occupancy / capacity;
    if (ratio >= 1.0) return 'LOTADO';
    if (ratio >= 0.8) return 'ATENÇÃO';
    return 'LIVRE';
  }

  /// Diretriz operacional explícita para o operador de campo (Putjorn 2025).
  static String occupancyDirective(int occupancy, int capacity) {
    if (capacity <= 0) return 'Monitoramento sem limite físico definido';
    final ratio = occupancy / capacity;
    if (ratio >= 1.0) return 'Limite atingido · aguardar saída antes de chamar';
    if (ratio >= 0.8) return 'Próximo do limite · controlar entrada de grupos';
    final remaining = capacity - occupancy;
    return 'Entrada liberada · $remaining vaga${remaining == 1 ? '' : 's'} disponíve${remaining == 1 ? 'l' : 'is'}';
  }

  /// Ícone semântico de estado (nunca depender só de cor sob sol direto).
  static IconData occupancyIcon(int occupancy, int capacity) {
    if (capacity <= 0) return Icons.info_outline;
    final ratio = occupancy / capacity;
    if (ratio >= 1.0) return Icons.error;
    if (ratio >= 0.8) return Icons.warning_amber_rounded;
    return Icons.check_circle;
  }

  /// Variante de alto contraste: alias explícito do tema único.
  static ThemeData get fieldHighContrast => themeData;

  static final ThemeData _cachedThemeData = _buildThemeData();

  static ThemeData get themeData => _cachedThemeData;

  static ThemeData _buildThemeData() {
    GoogleFonts.config.allowRuntimeFetching = false;

    const textTheme = TextTheme(
      displayLarge: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w700,
        fontSize: 32,
        height: 1.15,
      ),
      displayMedium: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w700,
        fontSize: 24,
        height: 1.2,
      ),
      displaySmall: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w700,
        fontSize: 20,
      ),
      headlineLarge: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w700,
      ),
      headlineMedium: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w700,
      ),
      headlineSmall: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w700,
      ),
      titleLarge: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w700,
        fontSize: 18,
      ),
      titleMedium: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w600,
        fontSize: 16,
      ),
      titleSmall: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w600,
        fontSize: 14,
      ),
      bodyLarge: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontSize: 18,
        height: 1.35,
      ),
      bodyMedium: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontSize: 16,
        height: 1.35,
      ),
      bodySmall: TextStyle(
        fontFamily: fontFamily,
        color: textMuted,
        fontSize: 13,
        height: 1.35,
      ),
      labelLarge: TextStyle(
        fontFamily: fontFamily,
        color: textPrimary,
        fontWeight: FontWeight.w600,
        fontSize: 15,
      ),
      labelMedium: TextStyle(
        fontFamily: fontFamily,
        color: textMuted,
        fontWeight: FontWeight.w600,
        fontSize: 13,
      ),
      labelSmall: TextStyle(
        fontFamily: fontFamily,
        color: textMuted,
        fontWeight: FontWeight.w600,
        fontSize: 12,
      ),
    );

    return ThemeData(
      useMaterial3: true,
      fontFamily: fontFamily,
      // Tablet em campo: nunca densidade compacta — alvos ≥ 48dp.
      visualDensity: VisualDensity.standard,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      scaffoldBackgroundColor: background,
      primaryColor: primary,
      colorScheme: ColorScheme.fromSeed(
        seedColor: primary,
        primary: primaryDeep,
        onPrimary: onPrimary,
        secondary: secondaryDeep,
        onSecondary: onPrimary,
        error: danger,
        surface: surface,
        onSurface: textPrimary,
        outline: outline,
      ),
      textTheme: textTheme,
      iconTheme: const IconThemeData(color: textPrimary, size: 24),
      dividerColor: outline.withValues(alpha: 0.4),
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: outline.withValues(alpha: 0.45), width: 1.5),
        ),
        shadowColor: Colors.transparent,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: primaryDeep,
        foregroundColor: onPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        toolbarHeight: 60,
        titleTextStyle: TextStyle(
          fontFamily: fontFamily,
          color: onPrimary,
          fontSize: 20,
          fontWeight: FontWeight.w700,
        ),
      ),
      tabBarTheme: const TabBarThemeData(
        labelColor: onPrimary,
        unselectedLabelColor: Color(0xDDFFFFFF),
        indicatorColor: onPrimary,
        indicatorSize: TabBarIndicatorSize.tab,
        labelStyle: TextStyle(
          fontFamily: fontFamily,
          fontWeight: FontWeight.w700,
          fontSize: 13,
          letterSpacing: 0.6,
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primaryDeep,
          foregroundColor: onPrimary,
          minimumSize: const Size(minTouch, minTouch),
          elevation: 0,
          shadowColor: Colors.transparent,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          textStyle: const TextStyle(
            fontFamily: fontFamily,
            fontWeight: FontWeight.w700,
            fontSize: 16,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: primaryDeep,
          backgroundColor: surface,
          minimumSize: const Size(minTouch, minTouch),
          side: const BorderSide(color: primaryDeep, width: 2),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
          textStyle: const TextStyle(
            fontFamily: fontFamily,
            fontWeight: FontWeight.w700,
            fontSize: 15,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: primaryDeep,
          minimumSize: const Size(minTouch, minTouch),
          textStyle: const TextStyle(
            fontFamily: fontFamily,
            fontWeight: FontWeight.w700,
            fontSize: 15,
          ),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(
          foregroundColor: textPrimary,
          minimumSize: const Size(minTouch, minTouch),
          tapTargetSize: MaterialTapTargetSize.padded,
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: primaryDeep,
        foregroundColor: onPrimary,
        elevation: 0,
        focusElevation: 0,
        hoverElevation: 0,
        highlightElevation: 0,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: surface,
        labelStyle: const TextStyle(
          fontFamily: fontFamily,
          color: textMuted,
          fontWeight: FontWeight.w600,
        ),
        hintStyle: const TextStyle(fontFamily: fontFamily, color: textFaint),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 16,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: outline, width: 1.5),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: outline, width: 1.5),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: primaryDeep, width: 2.5),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: background,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: outline, width: 1.5),
        ),
        titleTextStyle: textTheme.displayMedium,
        contentTextStyle: textTheme.bodyMedium,
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: surface,
        elevation: 2,
        textStyle: textTheme.bodyMedium,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: outline, width: 1.5),
        ),
      ),
      snackBarTheme: const SnackBarThemeData(
        backgroundColor: textPrimary,
        contentTextStyle: TextStyle(
          fontFamily: fontFamily,
          color: onPrimary,
          fontSize: 15,
          fontWeight: FontWeight.w600,
        ),
        behavior: SnackBarBehavior.floating,
      ),
      chipTheme: ChipThemeData(
        backgroundColor: surfaceMuted,
        labelStyle: const TextStyle(
          fontFamily: fontFamily,
          color: textPrimary,
          fontWeight: FontWeight.w600,
        ),
        side: const BorderSide(color: outline),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: primaryDeep,
      ),
    );
  }
}
