#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "RegionZero.generated.h"
class UStaticMeshComponent;
UCLASS()
class ECHOESOFUNITY_API ARegionZero : public AActor
{
    GENERATED_BODY()
public:
    ARegionZero();
protected:
    virtual void OnConstruction(const FTransform& Transform) override;
private:
    UPROPERTY(VisibleAnywhere)
    TObjectPtr<USceneComponent> SceneRoot;
    UPROPERTY(Transient)
    TArray<TObjectPtr<UStaticMeshComponent>> GeneratedMeshes;
    void AddBlock(const FString& Name, const FVector& Position, const FVector& Scale, const FLinearColor& Tint);
};
