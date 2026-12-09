// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'enterprise_receipt.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class EnterpriseReceiptAdapter extends TypeAdapter<EnterpriseReceipt> {
  @override
  final int typeId = 4;

  @override
  EnterpriseReceipt read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return EnterpriseReceipt(
      id: fields[0] as String,
      receiptRef: fields[23] as String,
      placeId: fields[1] as String,
      linkedRef: fields[2] as String,
      documentKind: fields[3] as String,
      receiptNumber: fields[4] as String,
      ticketLabel: fields[5] as String,
      tableLabel: fields[6] as String?,
      paxQty: fields[7] as int,
      channel: fields[8] as String,
      state: fields[9] as String,
      paymentRef: fields[10] as String?,
      paymentMethodRef: fields[11] as String?,
      paymentAmountCents: fields[12] as int?,
      paymentState: fields[13] as String?,
      verifyCode: fields[14] as String,
      reprintCount: fields[15] as int,
      issuedAt: fields[16] as DateTime,
      issuedAtBrt: fields[17] as String,
      voidedAt: fields[18] as DateTime?,
      voidReason: fields[19] as String?,
      sessionId: fields[20] as String?,
      deviceId: fields[21] as String?,
      isSynced: fields[22] as bool,
    );
  }

  @override
  void write(BinaryWriter writer, EnterpriseReceipt obj) {
    writer
      ..writeByte(24)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(23)
      ..write(obj.receiptRef)
      ..writeByte(1)
      ..write(obj.placeId)
      ..writeByte(2)
      ..write(obj.linkedRef)
      ..writeByte(3)
      ..write(obj.documentKind)
      ..writeByte(4)
      ..write(obj.receiptNumber)
      ..writeByte(5)
      ..write(obj.ticketLabel)
      ..writeByte(6)
      ..write(obj.tableLabel)
      ..writeByte(7)
      ..write(obj.paxQty)
      ..writeByte(8)
      ..write(obj.channel)
      ..writeByte(9)
      ..write(obj.state)
      ..writeByte(10)
      ..write(obj.paymentRef)
      ..writeByte(11)
      ..write(obj.paymentMethodRef)
      ..writeByte(12)
      ..write(obj.paymentAmountCents)
      ..writeByte(13)
      ..write(obj.paymentState)
      ..writeByte(14)
      ..write(obj.verifyCode)
      ..writeByte(15)
      ..write(obj.reprintCount)
      ..writeByte(16)
      ..write(obj.issuedAt)
      ..writeByte(17)
      ..write(obj.issuedAtBrt)
      ..writeByte(18)
      ..write(obj.voidedAt)
      ..writeByte(19)
      ..write(obj.voidReason)
      ..writeByte(20)
      ..write(obj.sessionId)
      ..writeByte(21)
      ..write(obj.deviceId)
      ..writeByte(22)
      ..write(obj.isSynced);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is EnterpriseReceiptAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
