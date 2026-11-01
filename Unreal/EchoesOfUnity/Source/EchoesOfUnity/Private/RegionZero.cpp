#include "RegionZero.h"
#include "Components/StaticMeshComponent.h"
#include "UObject/ConstructorHelpers.h"
#include "Materials/MaterialInstanceDynamic.h"
ARegionZero::ARegionZero()
{
    PrimaryActorTick.bCanEverTick = false;
    SceneRoot = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
    RootComponent = SceneRoot;
}
void ARegionZero::AddBlock(const FString& Name, const FVector& Position, const FVector& Scale, const FLinearColor& Tint)
{
    UStaticMeshComponent* Mesh = NewObject<UStaticMeshComponent>(this, *Name);
    Mesh->SetupAttachment(SceneRoot);
    Mesh->SetRelativeLocation(Position);
    Mesh->SetRelativeScale3D(Scale);
    Mesh->SetCollisionProfileName(TEXT("BlockAll"));
    static const ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (Cube.Succeeded()) Mesh->SetStaticMesh(Cube.Object);
    Mesh->RegisterComponent();
    AddInstanceComponent(Mesh);
    GeneratedMeshes.Add(Mesh);
}
void ARegionZero::OnConstruction(const FTransform& Transform)
{
    Super::OnConstruction(Transform);
    for (UStaticMeshComponent* Mesh : GeneratedMeshes)
    {
        if (IsValid(Mesh)) Mesh->DestroyComponent();
    }
    GeneratedMeshes.Empty();
    // Engine cube is 100cm. Top of floor is at Z=-100cm; character starts at Z=100cm.
    AddBlock(TEXT("Ground"), FVector(0,0,-150), FVector(50,50,1), FLinearColor(0.25f,0.55f,0.22f));
    AddBlock(TEXT("NorthRock"), FVector(850,600,-30), FVector(2,2,1.4f), FLinearColor::Gray);
    AddBlock(TEXT("WestRock"), FVector(-900,350,-30), FVector(3,1.5f,1.4f), FLinearColor::Gray);
    AddBlock(TEXT("EastRock"), FVector(450,-1000,-30), FVector(1.5f,2.5f,1.4f), FLinearColor::Gray);
}
