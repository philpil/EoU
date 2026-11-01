#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "EoUCharacter.generated.h"
class USpringArmComponent;
class UCameraComponent;
UCLASS()
class ECHOESOFUNITY_API AEoUCharacter : public ACharacter
{
    GENERATED_BODY()
public:
    AEoUCharacter();
    virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;
private:
    UPROPERTY(VisibleAnywhere, Category="Camera")
    TObjectPtr<USpringArmComponent> CameraBoom;
    UPROPERTY(VisibleAnywhere, Category="Camera")
    TObjectPtr<UCameraComponent> FollowCamera;
    void MoveForward(float Value);
    void MoveRight(float Value);
    void Turn(float Value);
    void LookUp(float Value);
};
