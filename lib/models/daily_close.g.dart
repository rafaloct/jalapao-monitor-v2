// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'daily_close.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class DailyCloseAdapter extends TypeAdapter<DailyClose> {
  @override
  final int typeId = 5;

  @override
  DailyClose read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return DailyClose(
      id: fields[19] as String,
      closeRef: fields[0] as String,
      placeId: fields[1] as String,
      closeDate: fields[2] as String,
      state: fields[3] as String,
      revision: fields[4] as int,
      reopenCount: fields[5] as int,
      inputMode: fields[6] as String,
      totalsJson: fields[7] as String,
      findingsJson: fields[8] as String,
      divergencesJson: fields[9] as String,
      eventCursorJson: fields[10] as String,
      computedAt: fields[11] as DateTime,
      attestedAt: fields[12] as DateTime?,
      attestedBy: fields[13] as String?,
      supersededAt: fields[14] as DateTime?,
      supersededBy: fields[15] as String?,
      supersedeReason: fields[16] as String?,
      specVersion: fields[17] as String,
      isSynced: fields[18] as bool,
    );
  }

  @override
  void write(BinaryWriter writer, DailyClose obj) {
    writer
      ..writeByte(20)
      ..writeByte(19)
      ..write(obj.id)
      ..writeByte(0)
      ..write(obj.closeRef)
      ..writeByte(1)
      ..write(obj.placeId)
      ..writeByte(2)
      ..write(obj.closeDate)
      ..writeByte(3)
      ..write(obj.state)
      ..writeByte(4)
      ..write(obj.revision)
      ..writeByte(5)
      ..write(obj.reopenCount)
      ..writeByte(6)
      ..write(obj.inputMode)
      ..writeByte(7)
      ..write(obj.totalsJson)
      ..writeByte(8)
      ..write(obj.findingsJson)
      ..writeByte(9)
      ..write(obj.divergencesJson)
      ..writeByte(10)
      ..write(obj.eventCursorJson)
      ..writeByte(11)
      ..write(obj.computedAt)
      ..writeByte(12)
      ..write(obj.attestedAt)
      ..writeByte(13)
      ..write(obj.attestedBy)
      ..writeByte(14)
      ..write(obj.supersededAt)
      ..writeByte(15)
      ..write(obj.supersededBy)
      ..writeByte(16)
      ..write(obj.supersedeReason)
      ..writeByte(17)
      ..write(obj.specVersion)
      ..writeByte(18)
      ..write(obj.isSynced);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DailyCloseAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
