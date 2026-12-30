import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../models/place.dart';
import '../providers/place_provider.dart';
import '../services/places/place_gallery.dart';
import '../theme/jalapao_theme.dart';
import '../theme/place_type_style.dart';

class PlaceFormScreen extends StatefulWidget {
  const PlaceFormScreen({super.key});

  @override
  State<PlaceFormScreen> createState() => _PlaceFormScreenState();
}

class _PlaceFormScreenState extends State<PlaceFormScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameTEC = TextEditingController();
  final _capacityTEC = TextEditingController();
  final _ownerNameTEC = TextEditingController();
  final _phoneTC = TextEditingController();
  final _descriptionTEC = TextEditingController();
  final _hoursTC = TextEditingController();
  final _latTEC = TextEditingController();
  final _lonTEC = TextEditingController();

  String _selectedType = 'fervedouro';
  double? _latitude;
  bool _locatingGPS = false;
  List<String> _photoPaths = [];
  PlaceGalleryDraftStore? _draftStore;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _restorePhotoDraft();
  }

  /// #323: fotos escolhidas persistem em rascunho local — fechar e reabrir
  /// o formulário (ou o app) não perde a galeria em montagem.
  Future<void> _restorePhotoDraft() async {
    final store = await PlaceGalleryDraftStore.open();
    final paths = await store.load();
    if (!mounted) return;
    setState(() {
      _draftStore = store;
      _photoPaths = paths;
    });
  }

  Future<void> _addPhoto(String sourcePath) async {
    try {
      final store = _draftStore ?? await PlaceGalleryDraftStore.open();
      final paths = await store.add(sourcePath);
      if (!mounted) return;
      setState(() {
        _draftStore = store;
        _photoPaths = paths;
      });
    } on PlaceGalleryException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.message),
          duration: const Duration(seconds: 4),
        ),
      );
    }
  }

  static const List<String> placeTypes = Place.validTypes;

  /// Localização GPS em dois estágios: baixa precisão imediata → alta precisão em background
  Future<void> _getGPS() async {
    setState(() => _locatingGPS = true);

    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'GPS desativado. Ative a localização no dispositivo.',
            ),
            duration: Duration(seconds: 3),
          ),
        );
        setState(() => _locatingGPS = false);
        return;
      }

      LocationPermission permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
        if (permission == LocationPermission.denied) {
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Permissão de localização negada.'),
              duration: Duration(seconds: 3),
            ),
          );
          setState(() => _locatingGPS = false);
          return;
        }
      }

      if (permission == LocationPermission.deniedForever) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text(
              'Localização bloqueada nas configurações do app.',
            ),
            // Web: permissão de GPS é do navegador (cadeado da barra de
            // endereço), não há tela de configurações do app.
            action: kIsWeb
                ? null
                : SnackBarAction(
                    label: 'Configurações',
                    onPressed: () => Geolocator.openAppSettings(),
                  ),
            duration: const Duration(seconds: 5),
          ),
        );
        setState(() => _locatingGPS = false);
        return;
      }

      final coarse = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.low,
        timeLimit: const Duration(seconds: 5),
      );

      if (!mounted) return;
      setState(() {
        _latitude = coarse.latitude;
        _latTEC.text = coarse.latitude.toString();
        _lonTEC.text = coarse.longitude.toString();
      });

      final precise = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
        timeLimit: const Duration(seconds: 20),
      );

      if (!mounted) return;
      setState(() {
        _latitude = precise.latitude;
        _latTEC.text = precise.latitude.toString();
        _lonTEC.text = precise.longitude.toString();
        _locatingGPS = false;
      });
    } catch (e) {
      if (!mounted) return;
      if (_latitude == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Erro ao obter GPS: $e'),
            duration: const Duration(seconds: 3),
          ),
        );
      }
      setState(() => _locatingGPS = false);
    }
  }

  Future<void> _pickImage() async {
    if (_photoPaths.length >= 5) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Máximo de 5 fotos permitidas'),
          duration: Duration(seconds: 2),
        ),
      );
      return;
    }

    final picker = ImagePicker();

    showModalBottomSheet<void>(
      context: context,
      builder: (context) => Container(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.camera_alt),
              title: const Text('Câmera'),
              onTap: () async {
                Navigator.pop(context);
                final image = await picker.pickImage(
                  source: ImageSource.camera,
                  imageQuality: 60,
                  maxWidth: 1920,
                );
                if (image != null && mounted) {
                  await _addPhoto(image.path);
                }
              },
            ),
            ListTile(
              leading: const Icon(Icons.image),
              title: const Text('Galeria'),
              onTap: () async {
                Navigator.pop(context);
                final image = await picker.pickImage(
                  source: ImageSource.gallery,
                  imageQuality: 60,
                  maxWidth: 1920,
                );
                if (image != null && mounted) {
                  await _addPhoto(image.path);
                }
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _removePhoto(int index) async {
    final store = _draftStore;
    if (store == null) {
      setState(() => _photoPaths.removeAt(index));
      return;
    }
    final paths = await store.removeAt(index);
    if (!mounted) return;
    setState(() => _photoPaths = paths);
  }

  Future<void> _savePlace() async {
    if (!_formKey.currentState!.validate()) return;

    final lat = double.tryParse(_latTEC.text);
    final lon = double.tryParse(_lonTEC.text);

    if (lat == null || lon == null) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'GPS não informado ou inválido. Tente buscar ou digite manualmente (ex: -10.5, -46.6).',
          ),
          duration: Duration(seconds: 4),
        ),
      );
      return;
    }

    if (lat >= 10.0 || lon >= -40.0) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Coordenadas fora da região do Jalapão! Verifique se esqueceu o sinal de menos (Ex: Lat -10.5, Lon -46.6)',
          ),
          duration: Duration(seconds: 5),
        ),
      );
      return;
    }

    final place = Place(
      id: '',
      name: _nameTEC.text,
      type: _selectedType,
      latitude: lat,
      longitude: lon,
      capacityTotal: int.parse(_capacityTEC.text),
      ownerName: _ownerNameTEC.text,
      contactPhone: _phoneTC.text,
      description: _descriptionTEC.text,
      operatingHours: _hoursTC.text.isEmpty ? null : _hoursTC.text,
      photoIds: const [],
    );

    if (_saving) return;
    setState(() => _saving = true);
    try {
      if (!mounted) return;
      await context.read<PlaceProvider>().addPlace(
        place,
        photoPaths: _photoPaths,
      );
      // Galeria enfileirada na outbox: o rascunho do formulário acabou
      // (as cópias ficam como arquivos da fila de upload).
      await _draftStore?.clear();
    } on PlaceGalleryException catch (e) {
      // Falha visível e formulário intacto para corrigir e tentar de novo.
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Foto não aceita: ${e.message}'),
          duration: const Duration(seconds: 5),
        ),
      );
      return;
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Não foi possível salvar agora: $e'),
          duration: const Duration(seconds: 5),
        ),
      );
      return;
    }

    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          _photoPaths.isEmpty
              ? 'Local cadastrado com sucesso! Será sincronizado em breve.'
              : 'Local cadastrado! As fotos sobem quando houver sinal.',
        ),
        duration: const Duration(seconds: 3),
      ),
    );

    if (!mounted) return;
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: JalapaoTheme.background,
      appBar: AppBar(
        title: const Text('Novo Local'),
        backgroundColor: JalapaoTheme.primaryDeep,
        foregroundColor: JalapaoTheme.onPrimary,
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 880),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _sectionCard(
                    title: '1. IDENTIFICAÇÃO E CAPACIDADE FÍSICA',
                    child: Column(
                      children: [
                        TextFormField(
                          controller: _nameTEC,
                          decoration: const InputDecoration(
                            labelText: 'Nome do Local *',
                            prefixIcon: Icon(Icons.location_on),
                          ),
                          validator: (v) =>
                              v?.isEmpty ?? true ? 'Campo obrigatório' : null,
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              flex: 2,
                              child: DropdownButtonFormField<String>(
                                initialValue: _selectedType,
                                decoration: const InputDecoration(
                                  labelText: 'Tipo de Local *',
                                  prefixIcon: Icon(Icons.category),
                                ),
                                items: placeTypes.map((type) {
                                  return DropdownMenuItem(
                                    value: type,
                                    child: Text(PlaceTypeStyle.label(type)),
                                  );
                                }).toList(),
                                onChanged: (value) => setState(
                                  () => _selectedType = value ?? 'fervedouro',
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: TextFormField(
                                controller: _capacityTEC,
                                decoration: InputDecoration(
                                  labelText:
                                      'Capacidade (${PlaceTypeStyle.unitLabel(_selectedType)}) *',
                                  prefixIcon: const Icon(Icons.groups),
                                ),
                                keyboardType: TextInputType.number,
                                validator: (v) => v?.isEmpty ?? true
                                    ? 'Campo obrigatório'
                                    : null,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  _sectionCard(
                    title: '2. LOCALIZAÇÃO GPS',
                    backgroundColor: JalapaoTheme.cardWater,
                    borderColor: JalapaoTheme.secondaryDeep,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            ElevatedButton.icon(
                              onPressed: _locatingGPS ? null : _getGPS,
                              style: ElevatedButton.styleFrom(
                                backgroundColor: JalapaoTheme.secondaryDeep,
                              ),
                              icon: const Icon(Icons.my_location),
                              label: Text(
                                _locatingGPS
                                    ? 'Buscando...'
                                    : 'Obter Localização',
                              ),
                            ),
                            if (_locatingGPS) ...[
                              const SizedBox(width: 16),
                              const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: TextFormField(
                                controller: _latTEC,
                                decoration: const InputDecoration(
                                  labelText: 'Latitude',
                                  fillColor: JalapaoTheme.surface,
                                ),
                                keyboardType:
                                    const TextInputType.numberWithOptions(
                                      decimal: true,
                                      signed: true,
                                    ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: TextFormField(
                                controller: _lonTEC,
                                decoration: const InputDecoration(
                                  labelText: 'Longitude',
                                  fillColor: JalapaoTheme.surface,
                                ),
                                keyboardType:
                                    const TextInputType.numberWithOptions(
                                      decimal: true,
                                      signed: true,
                                    ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  _sectionCard(
                    title: '3. RESPONSÁVEL E OPERAÇÃO',
                    child: Column(
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: TextFormField(
                                controller: _ownerNameTEC,
                                decoration: const InputDecoration(
                                  labelText: 'Nome do Proprietário *',
                                  prefixIcon: Icon(Icons.person),
                                ),
                                validator: (v) => v?.isEmpty ?? true
                                    ? 'Campo obrigatório'
                                    : null,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: TextFormField(
                                controller: _phoneTC,
                                decoration: const InputDecoration(
                                  labelText: 'Telefone (opcional)',
                                  prefixIcon: Icon(Icons.phone),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _hoursTC,
                          decoration: const InputDecoration(
                            labelText: 'Horário (ex: 08:00-18:00)',
                            prefixIcon: Icon(Icons.access_time),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _descriptionTEC,
                          decoration: const InputDecoration(
                            labelText: 'Descrição (opcional)',
                            prefixIcon: Icon(Icons.description),
                          ),
                          maxLines: 3,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  _sectionCard(
                    title: '4. FOTOS (MÁXIMO 5)',
                    child: _photoPaths.isEmpty
                        ? Align(
                            alignment: Alignment.centerLeft,
                            child: OutlinedButton.icon(
                              onPressed: _pickImage,
                              icon: const Icon(Icons.camera_alt),
                              label: const Text('Adicionar Foto'),
                            ),
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              GridView.count(
                                crossAxisCount: 3,
                                mainAxisSpacing: 8,
                                crossAxisSpacing: 8,
                                shrinkWrap: true,
                                physics: const NeverScrollableScrollPhysics(),
                                children: _photoPaths.asMap().entries.map((
                                  entry,
                                ) {
                                  return Stack(
                                    fit: StackFit.expand,
                                    children: [
                                      ClipRRect(
                                        borderRadius: BorderRadius.circular(10),
                                        child: _GalleryPhotoPreview(
                                          path: entry.value,
                                        ),
                                      ),
                                      Positioned(
                                        top: 4,
                                        right: 4,
                                        child: IconButton(
                                          tooltip: 'Remover foto',
                                          onPressed: () =>
                                              _removePhoto(entry.key),
                                          style: IconButton.styleFrom(
                                            backgroundColor:
                                                JalapaoTheme.danger,
                                            foregroundColor:
                                                JalapaoTheme.onPrimary,
                                          ),
                                          icon: const Icon(
                                            Icons.close,
                                            size: 20,
                                          ),
                                        ),
                                      ),
                                    ],
                                  );
                                }).toList(),
                              ),
                              if (_photoPaths.length < 5) ...[
                                const SizedBox(height: 10),
                                OutlinedButton.icon(
                                  onPressed: _pickImage,
                                  icon: const Icon(Icons.add_a_photo),
                                  label: const Text('Adicionar mais'),
                                ),
                              ],
                            ],
                          ),
                  ),
                  const SizedBox(height: 20),
                  SizedBox(
                    height: 56,
                    child: ElevatedButton.icon(
                      onPressed: _saving ? null : _savePlace,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: JalapaoTheme.primaryDeep,
                        foregroundColor: JalapaoTheme.onPrimary,
                      ),
                      icon: const Icon(Icons.save_outlined),
                      label: const Text(
                        'Salvar Local Offline',
                        style: TextStyle(fontSize: 16),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _sectionCard({
    required String title,
    required Widget child,
    Color backgroundColor = JalapaoTheme.surface,
    Color borderColor = JalapaoTheme.outline,
  }) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: borderColor.withValues(alpha: 0.65),
          width: 1.5,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.1,
              color: JalapaoTheme.primaryDeep,
            ),
          ),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }

  @override
  void dispose() {
    _nameTEC.dispose();
    _capacityTEC.dispose();
    _ownerNameTEC.dispose();
    _phoneTC.dispose();
    _descriptionTEC.dispose();
    _hoursTC.dispose();
    _latTEC.dispose();
    _lonTEC.dispose();
    super.dispose();
  }
}

/// Prévia da foto da galeria nas duas plataformas: lê os bytes pela API da
/// galeria (arquivo nativo ou box Hive web) em vez de `Image.file`, que não
/// existe no navegador.
class _GalleryPhotoPreview extends StatelessWidget {
  final String path;
  const _GalleryPhotoPreview({required this.path});

  @override
  Widget build(BuildContext context) {
    return FutureBuilder(
      future: PlaceGallery.readPhotoBytes(path),
      builder: (context, snapshot) {
        final bytes = snapshot.data;
        if (bytes == null) {
          return const ColoredBox(
            color: JalapaoTheme.surfaceMuted,
            child: Icon(Icons.image_outlined),
          );
        }
        return Image.memory(bytes, fit: BoxFit.cover);
      },
    );
  }
}
